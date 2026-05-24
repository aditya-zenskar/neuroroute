"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type {
  AIInsightEvent,
  CircuitChangeEvent,
  GatewayEvent,
  MetricsSnapshot,
  RequestEvent,
  TimeSeriesPoint,
} from "../types";

const GATEWAY_URL =
  process.env.NEXT_PUBLIC_GATEWAY_URL || "http://localhost:8080";
const MAX_REQUESTS = 60;
const MAX_HISTORY = 60;

export interface GatewayState {
  connected: boolean;
  metrics: MetricsSnapshot | null;
  requests: RequestEvent[];
  lastCircuitChange: CircuitChangeEvent | null;
  aiInsight: AIInsightEvent | null;
  timeSeries: TimeSeriesPoint[];
}

const DEMO_METRICS: MetricsSnapshot = {
  type: "metrics",
  total_rps: 847,
  total_requests_served: 142_300,
  services: {
    "user-service": {
      instances: [
        {
          id: "user-1",
          url: "http://user-service-1:9001",
          healthy: true,
          circuit_state: "CLOSED",
          weight: 50,
          rps: 312,
          latency_p50: 38,
          latency_p95: 95,
          latency_p99: 180,
          error_rate: 0.008,
          total_requests: 58200,
          cache_hit_rate: 0.34,
        },
        {
          id: "user-2",
          url: "http://user-service-2:9001",
          healthy: true,
          circuit_state: "CLOSED",
          weight: 50,
          rps: 298,
          latency_p50: 42,
          latency_p95: 105,
          latency_p99: 195,
          error_rate: 0.012,
          total_requests: 55100,
          cache_hit_rate: 0.31,
        },
      ],
    },
    "payment-service": {
      instances: [
        {
          id: "payment-1",
          url: "http://payment-service:9002",
          healthy: true,
          circuit_state: "CLOSED",
          weight: 100,
          rps: 148,
          latency_p50: 52,
          latency_p95: 145,
          latency_p99: 290,
          error_rate: 0.003,
          total_requests: 18900,
          cache_hit_rate: 0,
        },
      ],
    },
    "auth-service": {
      instances: [
        {
          id: "auth-1",
          url: "http://auth-service:9003",
          healthy: true,
          circuit_state: "CLOSED",
          weight: 100,
          rps: 89,
          latency_p50: 14,
          latency_p95: 38,
          latency_p99: 65,
          error_rate: 0.001,
          total_requests: 10100,
          cache_hit_rate: 0.62,
        },
      ],
    },
  },
};

export function useGatewayStream(): GatewayState {
  const [connected, setConnected] = useState(false);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(DEMO_METRICS);
  const [requests, setRequests] = useState<RequestEvent[]>([]);
  const [lastCircuitChange, setLastCircuitChange] =
    useState<CircuitChangeEvent | null>(null);
  const [aiInsight, setAiInsight] = useState<AIInsightEvent | null>(null);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesPoint[]>([]);

  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelayRef = useRef(1000);

  const connect = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
    }

    const es = new EventSource(`${GATEWAY_URL}/gateway/events`);
    esRef.current = es;

    es.onopen = () => {
      setConnected(true);
      retryDelayRef.current = 1000;
    };

    es.onmessage = (e) => {
      try {
        // Gateway sends {type, data:{...}} — unwrap to flat {type, ...fields}
        const raw = JSON.parse(e.data) as { type: string; data?: Record<string, unknown> };
        const event = (raw.data && typeof raw.data === "object")
          ? ({ type: raw.type, ...raw.data } as unknown as GatewayEvent)
          : (raw as unknown as GatewayEvent);

        switch (event.type) {
          case "metrics": {
            const snap = event as MetricsSnapshot;
            if (!snap.services) break;
            setMetrics(snap);
            const now = Date.now();
            let totalErrorRate = 0;
            const totalRPS = snap.total_rps ?? 0;
            let maxP95 = 0;
            let count = 0;
            for (const svc of Object.values(snap.services)) {
              for (const inst of (svc.instances ?? [])) {
                totalErrorRate += inst.error_rate ?? 0;
                maxP95 = Math.max(maxP95, inst.latency_p95 ?? 0);
                count++;
              }
            }
            const avgErrorRate = count > 0 ? totalErrorRate / count : 0;
            setTimeSeries((prev) => {
              const next = [
                ...prev,
                { t: now, rps: totalRPS, latency_p95: maxP95, error_rate: avgErrorRate },
              ];
              return next.slice(-MAX_HISTORY);
            });
            break;
          }
          case "request":
            setRequests((prev) => [event as RequestEvent, ...prev].slice(0, MAX_REQUESTS));
            break;
          case "circuit_change":
            setLastCircuitChange(event as CircuitChangeEvent);
            break;
          case "ai_insight":
            setAiInsight(event as AIInsightEvent);
            break;
        }
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      setConnected(false);
      es.close();
      esRef.current = null;
      const delay = Math.min(retryDelayRef.current * 2, 30000);
      retryDelayRef.current = delay;
      retryRef.current = setTimeout(connect, delay);
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      esRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [connect]);

  return { connected, metrics, requests, lastCircuitChange, aiInsight, timeSeries };
}
