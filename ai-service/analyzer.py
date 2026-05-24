"""
Gemini-powered traffic analyzer. Analyzes gateway metrics and recommends
routing weight adjustments plus anomaly descriptions.
"""
import asyncio
import json
import os
import re
import time
from collections import deque
from typing import Optional

import google.generativeai as genai

from models import AnalysisResult, AnomalyInfo, InstanceMetrics, MetricsSnapshot

# Keep last 10 snapshots per instance for trend analysis.
_history: dict[str, deque] = {}
_lock = asyncio.Lock()
_last_call_time: float = 0.0
_min_interval: float = 120.0  # seconds between Gemini calls (free tier: 20 req/day)

SYSTEM_PROMPT = """You are NeuroRoute AI, an intelligent API gateway traffic analyzer.
Your job is to analyze real-time microservice metrics and provide actionable routing recommendations.
You must respond with ONLY valid JSON — no markdown, no explanation outside the JSON.
The JSON must match this exact schema:
{
  "routing_adjustments": {"instance_id": weight_int, ...},
  "reasoning": "2-4 sentence string",
  "anomalies": [{"instance": "id", "type": "latency_spike|error_surge|circuit_open|degraded", "severity": "low|medium|high|critical", "description": "string"}],
  "health_summary": "one sentence string"
}
Routing weights per service must sum to 100. Only include healthy, non-open-circuit instances."""


def _push_history(snap: MetricsSnapshot) -> None:
    for svc_name, svc in snap.services.items():
        for inst in svc.instances:
            key = inst.id
            if key not in _history:
                _history[key] = deque(maxlen=10)
            _history[key].append({
                "ts": time.time(),
                "latency_p95": inst.latency_p95,
                "error_rate": inst.error_rate,
                "circuit_state": inst.circuit_state,
                "rps": inst.rps,
            })


def _trend_summary(instance_id: str) -> str:
    hist = _history.get(instance_id, deque())
    if len(hist) < 3:
        return "insufficient history"
    latencies = [h["latency_p95"] for h in hist]
    trend = latencies[-1] - latencies[0]
    if trend > 50:
        return f"latency increasing (+{trend:.0f}ms over last {len(hist)} samples)"
    elif trend < -50:
        return f"latency improving ({trend:.0f}ms)"
    return "stable"


def _build_prompt(snap: MetricsSnapshot) -> str:
    lines = [f"Gateway metrics snapshot (total_rps={snap.total_rps:.1f}, served={snap.total_requests_served}):"]
    lines.append("")
    lines.append(f"{'Instance':<20} {'Service':<18} {'Health':<8} {'Circuit':<10} {'Weight':<7} {'RPS':<7} {'P95ms':<8} {'ErrRate':<9} {'Trend'}")
    lines.append("-" * 110)
    for svc_name, svc in snap.services.items():
        for inst in svc.instances:
            trend = _trend_summary(inst.id)
            lines.append(
                f"{inst.id:<20} {svc_name:<18} {'OK' if inst.healthy else 'DOWN':<8} "
                f"{inst.circuit_state:<10} {inst.weight:<7} {inst.rps:<7.1f} "
                f"{inst.latency_p95:<8.1f} {inst.error_rate:<9.3f} {trend}"
            )
    lines.append("")
    lines.append("Tasks:")
    lines.append("1. For each service, allocate routing weights (0-100, must sum to 100 per service) based on health, latency, and error rates.")
    lines.append("2. Detect anomalies: latency_spike (p95 > 2x service baseline), error_surge (error_rate > 10%), circuit_open, degraded (HALF_OPEN).")
    lines.append("3. Write a 2-4 sentence reasoning explaining your weight decisions with specific numbers.")
    lines.append("4. Write a 1-sentence health summary.")
    lines.append("")
    lines.append("Respond with ONLY the JSON object. No markdown, no code blocks.")
    return "\n".join(lines)


def _algorithmic_analysis(snap: MetricsSnapshot) -> AnalysisResult:
    """Fallback when Gemini is unavailable — pure algorithmic routing."""
    adjustments: dict[str, int] = {}
    anomalies: list[AnomalyInfo] = []

    for svc_name, svc in snap.services.items():
        eligible = [i for i in svc.instances if i.healthy and i.circuit_state != "OPEN"]
        if not eligible:
            for inst in svc.instances:
                adjustments[inst.id] = 0
            continue

        # Score each instance (lower is better).
        scores: dict[str, float] = {}
        for inst in eligible:
            score = inst.latency_p95 + inst.error_rate * 1000
            scores[inst.id] = max(score, 1.0)

        max_score = max(scores.values())
        inv_scores = {k: max_score / v for k, v in scores.items()}
        total_inv = sum(inv_scores.values())
        weights = {k: round(v / total_inv * 100) for k, v in inv_scores.items()}

        # Fix rounding so sum == 100.
        diff = 100 - sum(weights.values())
        if diff != 0 and weights:
            best = max(weights, key=weights.get)
            weights[best] += diff

        for inst in svc.instances:
            adjustments[inst.id] = weights.get(inst.id, 0)

        # Detect anomalies.
        if eligible:
            avg_p95 = sum(i.latency_p95 for i in eligible) / len(eligible)
            for inst in eligible:
                if inst.latency_p95 > avg_p95 * 2 and inst.latency_p95 > 100:
                    anomalies.append(AnomalyInfo(
                        instance=inst.id, type="latency_spike", severity="medium",
                        description=f"{inst.id} p95={inst.latency_p95:.0f}ms vs baseline {avg_p95:.0f}ms",
                    ))
                if inst.error_rate > 0.1:
                    anomalies.append(AnomalyInfo(
                        instance=inst.id, type="error_surge", severity="high",
                        description=f"{inst.id} error rate {inst.error_rate*100:.1f}% exceeds threshold",
                    ))
        for inst in svc.instances:
            if inst.circuit_state == "OPEN":
                anomalies.append(AnomalyInfo(
                    instance=inst.id, type="circuit_open", severity="critical",
                    description=f"{inst.id} circuit breaker is OPEN, traffic redirected",
                ))

    total_anomalies = len(anomalies)
    summary = f"All {len(snap.services)} services operating normally." if total_anomalies == 0 \
        else f"{total_anomalies} anomal{'y' if total_anomalies == 1 else 'ies'} detected across services."

    return AnalysisResult(
        routing_adjustments=adjustments,
        reasoning="Algorithmic routing based on inverse latency scores. No LLM available.",
        anomalies=anomalies,
        health_summary=summary,
    )


async def analyze(snap: MetricsSnapshot) -> AnalysisResult:
    global _last_call_time

    async with _lock:
        _push_history(snap)

        api_key = os.getenv("GEMINI_API_KEY", "")
        if not api_key:
            return _algorithmic_analysis(snap)

        now = time.time()
        if now - _last_call_time < _min_interval:
            return _algorithmic_analysis(snap)

        try:
            genai.configure(api_key=api_key)
            model = genai.GenerativeModel(
                model_name="gemini-2.5-flash",
                system_instruction=SYSTEM_PROMPT,
            )
            prompt = _build_prompt(snap)
            response = await asyncio.to_thread(
                model.generate_content,
                prompt,
                generation_config=genai.GenerationConfig(
                    temperature=0.3,
                    max_output_tokens=1024,
                ),
            )
            _last_call_time = time.time()
            raw = response.text.strip()

            # Strip markdown code blocks if present.
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)

            data = json.loads(raw)
            return AnalysisResult(**data)

        except json.JSONDecodeError:
            try:
                response2 = await asyncio.to_thread(
                    model.generate_content,
                    prompt + "\n\nIMPORTANT: Your last response was not valid JSON. Respond with ONLY a JSON object.",
                )
                raw2 = response2.text.strip()
                raw2 = re.sub(r"^```(?:json)?\s*", "", raw2)
                raw2 = re.sub(r"\s*```$", "", raw2)
                data2 = json.loads(raw2)
                return AnalysisResult(**data2)
            except Exception:
                return _algorithmic_analysis(snap)

        except Exception as exc:
            err_str = str(exc)
            if "429" in err_str or "quota" in err_str.lower():
                # Back off for 5 minutes on rate limit
                print(f"[analyzer] Rate limited by Gemini — backing off 300s")
                _last_call_time = time.time() + 300 - _min_interval
            else:
                print(f"[analyzer] Gemini error: {exc}")
            return _algorithmic_analysis(snap)
