export interface InstanceMetrics {
  id: string;
  url: string;
  healthy: boolean;
  circuit_state: "CLOSED" | "OPEN" | "HALF_OPEN";
  weight: number;
  rps: number;
  latency_p50: number;
  latency_p95: number;
  latency_p99: number;
  error_rate: number;
  total_requests: number;
  cache_hit_rate: number;
}

export interface ServiceMetrics {
  instances: InstanceMetrics[];
}

export interface MetricsSnapshot {
  type: "metrics";
  total_rps: number;
  total_requests_served: number;
  services: Record<string, ServiceMetrics>;
  timestamp?: number;
}

export interface RequestEvent {
  type: "request";
  id: string;
  method: string;
  path: string;
  service: string;
  instance: string;
  latency_ms: number;
  status: number;
  cached: boolean;
  retried: boolean;
  timestamp: number;
}

export interface CircuitChangeEvent {
  type: "circuit_change";
  service: string;
  instance: string;
  from: string;
  to: string;
  reason: string;
}

export interface AnomalyInfo {
  instance: string;
  type: string;
  severity: "low" | "medium" | "high" | "critical";
  description: string;
}

export interface AIInsightEvent {
  type: "ai_insight";
  routing_adjustments: Record<string, number>;
  reasoning: string;
  anomalies: AnomalyInfo[];
  health_summary: string;
  timestamp: number;
}

export type GatewayEvent =
  | MetricsSnapshot
  | RequestEvent
  | CircuitChangeEvent
  | AIInsightEvent
  | { type: "connected" };

export interface TimeSeriesPoint {
  t: number;
  rps: number;
  latency_p95: number;
  error_rate: number;
}
