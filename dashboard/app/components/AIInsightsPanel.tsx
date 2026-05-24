"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, AlertTriangle, CheckCircle, ChevronRight } from "lucide-react";
import type { AIInsightEvent } from "../types";

interface Props {
  insight: AIInsightEvent | null;
}

function useTypingEffect(text: string | undefined, speed = 18) {
  const safeText = text ?? "";
  const [displayed, setDisplayed] = useState(safeText);
  const prevRef = useRef(safeText);

  useEffect(() => {
    if (safeText === prevRef.current) return;
    prevRef.current = safeText;
    setDisplayed("");
    let i = 0;
    const interval = setInterval(() => {
      i++;
      setDisplayed(safeText.slice(0, i));
      if (i >= safeText.length) clearInterval(interval);
    }, speed);
    return () => clearInterval(interval);
  }, [safeText, speed]);

  return displayed;
}

const SEVERITY_COLOR = {
  low: "text-zinc-400 border-zinc-700",
  medium: "text-amber-400 border-amber-900/50",
  high: "text-orange-400 border-orange-900/50",
  critical: "text-red-400 border-red-900/50",
};

const DEMO_INSIGHT: AIInsightEvent = {
  type: "ai_insight",
  routing_adjustments: { "user-1": 50, "user-2": 50, "payment-1": 100, "auth-1": 100 },
  reasoning:
    "All instances are operating within normal parameters. User service instances show equal latency distribution, maintaining 50/50 weight split. Payment and auth services are single-instance and receiving full traffic.",
  anomalies: [],
  health_summary: "System healthy — all 4 instances within SLA thresholds.",
  timestamp: Date.now(),
};

export default function AIInsightsPanel({ insight }: Props) {
  const data = insight ?? DEMO_INSIGHT;
  const reasoning = useTypingEffect(data.reasoning);
  const [secondsAgo, setSecondsAgo] = useState(0);

  useEffect(() => {
    setSecondsAgo(0);
    const t = setInterval(() => setSecondsAgo((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [data.timestamp]);

  const hasAnomalies = data.anomalies.length > 0;

  return (
    <div className="card p-4 h-full flex flex-col gap-4 border-emerald-900/30 emerald-glow">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <Brain className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div>
            <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">AI Insights</div>
            <div className="text-[9px] font-mono text-zinc-600">gemini-2.5-flash</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[9px] font-mono text-zinc-500">{secondsAgo}s ago</span>
        </div>
      </div>

      {/* Health Summary */}
      <div
        className={`flex items-start gap-2 p-2 rounded-md border ${
          hasAnomalies
            ? "bg-amber-950/20 border-amber-900/40"
            : "bg-emerald-950/20 border-emerald-900/30"
        }`}
      >
        {hasAnomalies ? (
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
        ) : (
          <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
        )}
        <p className={`text-xs leading-relaxed ${hasAnomalies ? "text-amber-300" : "text-emerald-300"}`}>
          {data.health_summary}
        </p>
      </div>

      {/* Reasoning */}
      <div className="flex-1">
        <div className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest mb-1.5 flex items-center gap-1">
          <ChevronRight className="w-3 h-3" /> Routing Rationale
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-300 cursor-blink">
          {reasoning}
        </p>
      </div>

      {/* Routing Weights */}
      {Object.keys(data.routing_adjustments).length > 0 && (
        <div>
          <div className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest mb-2">
            AI Routing Weights
          </div>
          <div className="space-y-1.5">
            {Object.entries(data.routing_adjustments).map(([id, weight]) => (
              <WeightBar key={id} id={id} weight={weight} />
            ))}
          </div>
        </div>
      )}

      {/* Anomalies */}
      <AnimatePresence>
        {data.anomalies.map((a, i) => (
          <motion.div
            key={`${a.instance}-${a.type}`}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className={`p-2 rounded border text-[10px] font-mono ${SEVERITY_COLOR[a.severity] ?? SEVERITY_COLOR.medium}`}
          >
            <div className="flex items-center gap-1 mb-0.5">
              <AlertTriangle className="w-3 h-3" />
              <span className="font-bold uppercase">{a.type.replace("_", " ")}</span>
              <span className="text-zinc-500 ml-auto">{a.instance}</span>
            </div>
            <p className="text-zinc-400 leading-relaxed">{a.description}</p>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function WeightBar({ id, weight }: { id: string; weight: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[9px] font-mono text-zinc-500 w-16 truncate">{id}</span>
      <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400"
          animate={{ width: `${weight}%` }}
          transition={{ duration: 0.5, ease: "easeOut", type: "spring", stiffness: 80 }}
        />
      </div>
      <span className="text-[9px] font-mono text-emerald-400 w-7 text-right">{weight}%</span>
    </div>
  );
}
