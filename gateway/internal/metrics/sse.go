package metrics

import (
	"encoding/json"
	"sync"
)

type EventType string

const (
	EventMetrics       EventType = "metrics"
	EventRequest       EventType = "request"
	EventCircuitChange EventType = "circuit_change"
	EventAIInsight     EventType = "ai_insight"
)

type Event struct {
	Type EventType   `json:"type"`
	Data interface{} `json:"data"`
}

type MetricsEvent struct {
	TotalRPS            float64                   `json:"total_rps"`
	TotalRequestsServed int64                     `json:"total_requests_served"`
	Services            map[string]ServiceMetrics `json:"services"`
}

type ServiceMetrics struct {
	Instances []InstanceMetrics `json:"instances"`
}

type InstanceMetrics struct {
	ID            string  `json:"id"`
	URL           string  `json:"url"`
	Healthy       bool    `json:"healthy"`
	CircuitState  string  `json:"circuit_state"`
	Weight        int     `json:"weight"`
	RPS           float64 `json:"rps"`
	LatencyP50    float64 `json:"latency_p50"`
	LatencyP95    float64 `json:"latency_p95"`
	LatencyP99    float64 `json:"latency_p99"`
	ErrorRate     float64 `json:"error_rate"`
	TotalRequests int64   `json:"total_requests"`
	CacheHitRate  float64 `json:"cache_hit_rate"`
}

type RequestEvent struct {
	ID        string `json:"id"`
	Method    string `json:"method"`
	Path      string `json:"path"`
	Service   string `json:"service"`
	Instance  string `json:"instance"`
	LatencyMs int64  `json:"latency_ms"`
	Status    int    `json:"status"`
	Cached    bool   `json:"cached"`
	Retried   bool   `json:"retried"`
	Timestamp int64  `json:"timestamp"`
}

type CircuitChangeEvent struct {
	Service  string `json:"service"`
	Instance string `json:"instance"`
	From     string `json:"from"`
	To       string `json:"to"`
	Reason   string `json:"reason"`
}

type AIInsightEvent struct {
	RoutingAdjustments map[string]int `json:"routing_adjustments"`
	Reasoning          string         `json:"reasoning"`
	Anomalies          []AnomalyInfo  `json:"anomalies"`
	HealthSummary      string         `json:"health_summary"`
	Timestamp          int64          `json:"timestamp"`
}

type AnomalyInfo struct {
	Instance    string `json:"instance"`
	Type        string `json:"type"`
	Severity    string `json:"severity"`
	Description string `json:"description"`
}

// Broadcaster fans out events to all SSE subscribers.
type Broadcaster struct {
	mu          sync.RWMutex
	subscribers map[chan []byte]struct{}
}

func NewBroadcaster() *Broadcaster {
	return &Broadcaster{
		subscribers: make(map[chan []byte]struct{}),
	}
}

func (b *Broadcaster) Subscribe() chan []byte {
	ch := make(chan []byte, 64)
	b.mu.Lock()
	b.subscribers[ch] = struct{}{}
	b.mu.Unlock()
	return ch
}

func (b *Broadcaster) Unsubscribe(ch chan []byte) {
	b.mu.Lock()
	delete(b.subscribers, ch)
	b.mu.Unlock()
	close(ch)
}

func (b *Broadcaster) Publish(eventType EventType, data interface{}) {
	payload, err := json.Marshal(struct {
		Type EventType   `json:"type"`
		Data interface{} `json:"data"`
	}{Type: eventType, Data: data})
	if err != nil {
		return
	}
	msg := append([]byte("data: "), payload...)
	msg = append(msg, '\n', '\n')

	b.mu.RLock()
	defer b.mu.RUnlock()
	for ch := range b.subscribers {
		select {
		case ch <- msg:
		default:
			// Slow subscriber — drop the event.
		}
	}
}
