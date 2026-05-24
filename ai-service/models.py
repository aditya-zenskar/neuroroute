from pydantic import BaseModel, Field
from typing import Optional


class InstanceMetrics(BaseModel):
    id: str
    url: str
    healthy: bool
    circuit_state: str
    weight: int
    rps: float
    latency_p50: float
    latency_p95: float
    latency_p99: float
    error_rate: float
    total_requests: int
    cache_hit_rate: float


class ServiceMetrics(BaseModel):
    instances: list[InstanceMetrics]


class MetricsSnapshot(BaseModel):
    total_rps: float
    total_requests_served: int
    services: dict[str, ServiceMetrics]


class AnomalyInfo(BaseModel):
    instance: str
    type: str
    severity: str  # "low" | "medium" | "high" | "critical"
    description: str


class AnalysisResult(BaseModel):
    routing_adjustments: dict[str, int] = Field(
        description="Map of instance_id to new routing weight (0-100, per service must sum to 100)"
    )
    reasoning: str = Field(description="2-4 sentence explanation of routing decisions")
    anomalies: list[AnomalyInfo] = Field(default_factory=list)
    health_summary: str = Field(description="One-sentence overall system health summary")
