package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

type InstanceMetrics struct {
	ID           string  `json:"id"`
	URL          string  `json:"url"`
	Healthy      bool    `json:"healthy"`
	CircuitState string  `json:"circuit_state"`
	Weight       int     `json:"weight"`
	RPS          float64 `json:"rps"`
	LatencyP50   float64 `json:"latency_p50"`
	LatencyP95   float64 `json:"latency_p95"`
	LatencyP99   float64 `json:"latency_p99"`
	ErrorRate    float64 `json:"error_rate"`
	TotalRequests int64  `json:"total_requests"`
	CacheHitRate  float64 `json:"cache_hit_rate"`
}

type ServiceMetrics struct {
	Instances []InstanceMetrics `json:"instances"`
}

type MetricsSnapshot struct {
	TotalRPS            float64                    `json:"total_rps"`
	TotalRequestsServed int64                      `json:"total_requests_served"`
	Services            map[string]ServiceMetrics  `json:"services"`
}

type AnomalyInfo struct {
	Instance    string `json:"instance"`
	Type        string `json:"type"`
	Severity    string `json:"severity"`
	Description string `json:"description"`
}

type AnalysisResult struct {
	RoutingAdjustments map[string]int `json:"routing_adjustments"`
	Reasoning          string         `json:"reasoning"`
	Anomalies          []AnomalyInfo  `json:"anomalies"`
	HealthSummary      string         `json:"health_summary"`
}

type Client struct {
	url    string
	client *http.Client
}

func New(url string) *Client {
	return &Client{
		url: url,
		client: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func (c *Client) Analyze(ctx context.Context, snap MetricsSnapshot) (*AnalysisResult, error) {
	body, err := json.Marshal(snap)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url+"/analyze", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("ai service unreachable: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("ai service returned %d", resp.StatusCode)
	}
	var result AnalysisResult
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, err
	}
	return &result, nil
}
