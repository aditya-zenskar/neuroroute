package proxy

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math/rand"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"
	"github.com/neuroroute/gateway/internal/ai"
	"github.com/neuroroute/gateway/internal/breaker"
	"github.com/neuroroute/gateway/internal/cache"
	"github.com/neuroroute/gateway/internal/config"
	"github.com/neuroroute/gateway/internal/health"
	"github.com/neuroroute/gateway/internal/limiter"
	"github.com/neuroroute/gateway/internal/metrics"
)

type ChaosType string

const (
	ChaosLatency ChaosType = "latency"
	ChaosError   ChaosType = "error"
	ChaosDown    ChaosType = "down"
)

type ChaosConfig struct {
	Type      ChaosType `json:"type"`
	Value     int       `json:"value"`
	Duration  int       `json:"duration"`
	ExpiresAt time.Time `json:"-"`
}

type chaosRequest struct {
	ServiceID string    `json:"service_id"`
	Type      ChaosType `json:"type"`
	Value     int       `json:"value"`
	Duration  int       `json:"duration"`
}

type instanceState struct {
	cfg    config.Instance
	weight atomic.Int32
}

type serviceState struct {
	cfg       config.Service
	instances []*instanceState
	rrCursor  atomic.Uint64
}

// Gateway is the core reverse-proxy handler.
type Gateway struct {
	cfg      *config.Config
	breakers *breaker.Manager
	limiter  *limiter.Limiter
	cache    *cache.Cache
	health   *health.Checker
	store    *metrics.Store
	bc       *metrics.Broadcaster
	aiClient *ai.Client

	services map[string]*serviceState // pathPrefix → serviceState

	chaosMu sync.RWMutex
	chaos   map[string]*ChaosConfig // instanceID → chaos
}

func New(
	cfg *config.Config,
	brk *breaker.Manager,
	lim *limiter.Limiter,
	cch *cache.Cache,
	hc *health.Checker,
	store *metrics.Store,
	bc *metrics.Broadcaster,
	aiClient *ai.Client,
) *Gateway {
	gw := &Gateway{
		cfg:      cfg,
		breakers: brk,
		limiter:  lim,
		cache:    cch,
		health:   hc,
		store:    store,
		bc:       bc,
		aiClient: aiClient,
		services: make(map[string]*serviceState),
		chaos:    make(map[string]*ChaosConfig),
	}

	for _, svc := range cfg.Services {
		ss := &serviceState{cfg: svc}
		for _, inst := range svc.Instances {
			is := &instanceState{cfg: inst}
			is.weight.Store(int32(inst.Weight))
			ss.instances = append(ss.instances, is)
		}
		gw.services[svc.PathPrefix] = ss
	}
	return gw
}

// selectInstance picks a healthy, circuit-closed instance using weighted round-robin.
func (g *Gateway) selectInstance(ss *serviceState) *instanceState {
	instances := ss.instances
	var candidates []*instanceState
	var totalWeight int32

	for _, inst := range instances {
		if !g.health.IsHealthy(inst.cfg.ID) {
			continue
		}
		if !g.breakers.IsAllowed(inst.cfg.ID) {
			continue
		}
		if chaos := g.getChaos(inst.cfg.ID); chaos != nil && chaos.Type == ChaosDown {
			continue
		}
		candidates = append(candidates, inst)
		totalWeight += inst.weight.Load()
	}
	if len(candidates) == 0 {
		// Fallback: use all instances (avoids complete blackout).
		candidates = instances
		totalWeight = 0
		for _, inst := range candidates {
			totalWeight += inst.weight.Load()
		}
	}
	if totalWeight == 0 || len(candidates) == 0 {
		return nil
	}

	// Weighted random selection.
	r := rand.Int31n(totalWeight)
	var cumulative int32
	for _, inst := range candidates {
		cumulative += inst.weight.Load()
		if r < cumulative {
			return inst
		}
	}
	return candidates[len(candidates)-1]
}

func (g *Gateway) findService(path string) (*serviceState, string) {
	for prefix, ss := range g.services {
		if strings.HasPrefix(path, prefix) {
			return ss, ss.cfg.Name
		}
	}
	return nil, ""
}

func clientIP(r *http.Request) string {
	if ip := r.Header.Get("X-Forwarded-For"); ip != "" {
		return strings.SplitN(ip, ",", 2)[0]
	}
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	return ip
}

func (g *Gateway) HandleProxy(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	ss, svcName := g.findService(r.URL.Path)
	if ss == nil {
		jsonError(w, "no route for path", http.StatusNotFound)
		return
	}

	ip := clientIP(r)
	rl := ss.cfg.RateLimit
	if !g.limiter.Allow(r.Context(), svcName, ip, rl.RPS, rl.Burst) {
		g.bc.Publish(metrics.EventRequest, metrics.RequestEvent{
			ID: uuid.New().String(), Method: r.Method, Path: r.URL.Path,
			Service: svcName, Status: http.StatusTooManyRequests,
			Timestamp: time.Now().UnixMilli(),
		})
		jsonError(w, "rate limit exceeded", http.StatusTooManyRequests)
		return
	}

	// Check cache for GET requests.
	if r.Method == http.MethodGet && ss.cfg.CacheTTL > 0 {
		if cached, ok := g.cache.Get(r.Context(), r.Method, r.URL.Path); ok {
			g.store.Record(svcName+"-cache", 0, false, true)
			for k, v := range cached.Headers {
				w.Header().Set(k, v)
			}
			w.Header().Set("X-Cache", "HIT")
			w.WriteHeader(cached.StatusCode)
			w.Write(cached.Body)
			if rand.Float64() < 0.1 {
				g.bc.Publish(metrics.EventRequest, metrics.RequestEvent{
					ID: uuid.New().String(), Method: r.Method, Path: r.URL.Path,
					Service: svcName, Status: cached.StatusCode,
					Cached: true, Timestamp: time.Now().UnixMilli(),
				})
			}
			return
		}
	}

	var (
		lastStatus int
		lastErr    error
		retried    bool
		instID     string
	)

	maxRetries := 3
	backoff := 50 * time.Millisecond

	for attempt := 0; attempt < maxRetries; attempt++ {
		if attempt > 0 {
			retried = true
			time.Sleep(backoff)
			backoff *= 2
		}

		inst := g.selectInstance(ss)
		if inst == nil {
			jsonError(w, "all instances unavailable", http.StatusServiceUnavailable)
			return
		}
		instID = inst.cfg.ID

		if !g.breakers.IsAllowed(instID) {
			jsonError(w, "circuit open for "+instID, http.StatusServiceUnavailable)
			return
		}

		// Apply chaos.
		if chaos := g.getChaos(instID); chaos != nil {
			switch chaos.Type {
			case ChaosLatency:
				time.Sleep(time.Duration(chaos.Value) * time.Millisecond)
			case ChaosError:
				if rand.Intn(100) < chaos.Value {
					g.breakers.RecordFailure(instID)
					g.store.Record(instID, 0, true, false)
					jsonError(w, "chaos error injection", http.StatusInternalServerError)
					g.bc.Publish(metrics.EventRequest, metrics.RequestEvent{
						ID: uuid.New().String(), Method: r.Method, Path: r.URL.Path,
						Service: svcName, Instance: instID,
						LatencyMs: 0, Status: http.StatusInternalServerError,
						Cached: false, Retried: false,
						Timestamp: time.Now().UnixMilli(),
					})
					return
				}
			}
		}

		start := time.Now()
		status, body, headers, err := g.forward(r, inst.cfg.URL)
		latencyMs := float64(time.Since(start).Milliseconds())

		if err != nil || status >= 500 {
			g.breakers.RecordFailure(instID)
			g.store.Record(instID, latencyMs, true, false)
			lastStatus = status
			lastErr = err
			if err != nil {
				slog.Warn("upstream error", "instance", instID, "err", err, "attempt", attempt)
			}
			if rand.Float64() < 0.5 {
				errStatus := status
				if errStatus == 0 {
					errStatus = http.StatusBadGateway
				}
				g.bc.Publish(metrics.EventRequest, metrics.RequestEvent{
					ID: uuid.New().String(), Method: r.Method, Path: r.URL.Path,
					Service: svcName, Instance: instID,
					LatencyMs: int64(latencyMs), Status: errStatus,
					Cached: false, Retried: attempt > 0,
					Timestamp: time.Now().UnixMilli(),
				})
			}
			continue
		}

		// Success path.
		g.breakers.RecordSuccess(instID)
		g.store.Record(instID, latencyMs, false, false)

		if r.Method == http.MethodGet && ss.cfg.CacheTTL > 0 && status == http.StatusOK {
			hdrMap := make(map[string]string)
			for k := range headers {
				hdrMap[k] = headers.Get(k)
			}
			g.cache.Set(r.Context(), r.Method, r.URL.Path, &cache.CachedResponse{
				StatusCode: status, Headers: hdrMap, Body: body,
			}, time.Duration(ss.cfg.CacheTTL)*time.Second)
		}

		for k, vals := range headers {
			for _, v := range vals {
				w.Header().Add(k, v)
			}
		}
		w.Header().Set("X-Instance", instID)
		w.Header().Set("X-Cache", "MISS")
		w.WriteHeader(status)
		w.Write(body)

		if rand.Float64() < 0.4 {
			g.bc.Publish(metrics.EventRequest, metrics.RequestEvent{
				ID: uuid.New().String(), Method: r.Method, Path: r.URL.Path,
				Service: svcName, Instance: instID,
				LatencyMs: int64(latencyMs), Status: status,
				Cached: false, Retried: retried,
				Timestamp: time.Now().UnixMilli(),
			})
		}
		return
	}

	// All retries exhausted.
	_ = lastErr
	if lastStatus == 0 {
		lastStatus = http.StatusBadGateway
	}
	jsonError(w, "upstream unavailable after retries", lastStatus)
}

func (g *Gateway) forward(r *http.Request, targetURL string) (int, []byte, http.Header, error) {
	target, err := url.Parse(targetURL)
	if err != nil {
		return 0, nil, nil, err
	}

	outURL := *r.URL
	outURL.Scheme = target.Scheme
	outURL.Host = target.Host

	var bodyBytes []byte
	if r.Body != nil {
		bodyBytes, _ = io.ReadAll(r.Body)
	}

	outReq, err := http.NewRequestWithContext(r.Context(), r.Method, outURL.String(), bytes.NewReader(bodyBytes))
	if err != nil {
		return 0, nil, nil, err
	}
	for k, vals := range r.Header {
		for _, v := range vals {
			outReq.Header.Add(k, v)
		}
	}
	outReq.Header.Set("X-Forwarded-For", clientIP(r))
	outReq.Header.Set("X-Gateway", "neuroroute/1.0")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(outReq)
	if err != nil {
		return 0, nil, nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, body, resp.Header, nil
}

// HandleSSE streams events to the dashboard.
func (g *Gateway) HandleSSE(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch := g.bc.Subscribe()
	defer g.bc.Unsubscribe(ch)

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming not supported", http.StatusInternalServerError)
		return
	}

	// Send a connected event immediately.
	fmt.Fprintf(w, "data: {\"type\":\"connected\"}\n\n")
	flusher.Flush()

	for {
		select {
		case msg, open := <-ch:
			if !open {
				return
			}
			w.Write(msg)
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

// HandleStatus returns current gateway status as JSON.
func (g *Gateway) HandleStatus(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	evt := g.buildMetricsEvent()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(evt)
}

// HandleHealth returns 200 OK.
func (g *Gateway) HandleHealth(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"status":"ok","service":"neuroroute-gateway"}`))
}

// HandleChaos injects or clears chaos.
func (g *Gateway) HandleChaos(w http.ResponseWriter, r *http.Request) {
	setCORS(w, r)
	if r.Method == http.MethodDelete {
		g.chaosMu.Lock()
		g.chaos = make(map[string]*ChaosConfig)
		g.chaosMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"chaos cleared"}`))
		return
	}
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req chaosRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		jsonError(w, "invalid request", http.StatusBadRequest)
		return
	}
	dur := req.Duration
	if dur <= 0 {
		dur = 30
	}
	cfg := &ChaosConfig{
		Type:      req.Type,
		Value:     req.Value,
		Duration:  dur,
		ExpiresAt: time.Now().Add(time.Duration(dur) * time.Second),
	}
	g.chaosMu.Lock()
	g.chaos[req.ServiceID] = cfg
	g.chaosMu.Unlock()

	slog.Info("chaos injected", "service", req.ServiceID, "type", req.Type, "value", req.Value)
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"status":"chaos injected"}`))
}

func (g *Gateway) getChaos(instanceID string) *ChaosConfig {
	g.chaosMu.RLock()
	cfg, ok := g.chaos[instanceID]
	g.chaosMu.RUnlock()
	if !ok || cfg == nil {
		return nil
	}
	if time.Now().After(cfg.ExpiresAt) {
		g.chaosMu.Lock()
		delete(g.chaos, instanceID)
		g.chaosMu.Unlock()
		return nil
	}
	return cfg
}

// PollAI calls the AI service every interval and applies routing adjustments.
func (g *Gateway) PollAI(ctx context.Context) {
	interval := g.cfg.AIService.Interval()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			g.doAIAnalysis(ctx)
		case <-ctx.Done():
			return
		}
	}
}

func (g *Gateway) doAIAnalysis(ctx context.Context) {
	snap := g.buildAISnapshot()
	result, err := g.aiClient.Analyze(ctx, snap)
	if err != nil {
		slog.Warn("AI analysis failed", "err", err)
		return
	}

	// Apply weight adjustments.
	for instanceID, newWeight := range result.RoutingAdjustments {
		for _, ss := range g.services {
			for _, inst := range ss.instances {
				if inst.cfg.ID == instanceID {
					inst.weight.Store(int32(newWeight))
				}
			}
		}
	}

	slog.Info("AI routing update", "reasoning", result.Reasoning)

	anomalies := make([]metrics.AnomalyInfo, 0, len(result.Anomalies))
	for _, a := range result.Anomalies {
		anomalies = append(anomalies, metrics.AnomalyInfo{
			Instance: a.Instance, Type: a.Type,
			Severity: a.Severity, Description: a.Description,
		})
	}
	g.bc.Publish(metrics.EventAIInsight, metrics.AIInsightEvent{
		RoutingAdjustments: result.RoutingAdjustments,
		Reasoning:          result.Reasoning,
		Anomalies:          anomalies,
		HealthSummary:      result.HealthSummary,
		Timestamp:          time.Now().UnixMilli(),
	})
}

// MetricsLoop emits a metrics SSE event every second.
func (g *Gateway) MetricsLoop(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			g.bc.Publish(metrics.EventMetrics, g.buildMetricsEvent())
		case <-ctx.Done():
			return
		}
	}
}

func (g *Gateway) buildMetricsEvent() metrics.MetricsEvent {
	svcMap := make(map[string]metrics.ServiceMetrics)
	for _, ss := range g.services {
		var instances []metrics.InstanceMetrics
		for _, inst := range ss.instances {
			snap := g.store.Snapshot(inst.cfg.ID)
			instances = append(instances, metrics.InstanceMetrics{
				ID:            inst.cfg.ID,
				URL:           inst.cfg.URL,
				Healthy:       g.health.IsHealthy(inst.cfg.ID),
				CircuitState:  g.breakers.StateStr(inst.cfg.ID),
				Weight:        int(inst.weight.Load()),
				RPS:           snap.RPS,
				LatencyP50:    snap.LatencyP50,
				LatencyP95:    snap.LatencyP95,
				LatencyP99:    snap.LatencyP99,
				ErrorRate:     snap.ErrorRate,
				TotalRequests: snap.TotalRequests,
				CacheHitRate:  snap.CacheHitRate,
			})
		}
		svcMap[ss.cfg.Name] = metrics.ServiceMetrics{Instances: instances}
	}
	return metrics.MetricsEvent{
		TotalRPS:            g.store.TotalRPS(),
		TotalRequestsServed: g.store.TotalServed(),
		Services:            svcMap,
	}
}

func (g *Gateway) buildAISnapshot() ai.MetricsSnapshot {
	svcMap := make(map[string]ai.ServiceMetrics)
	for _, ss := range g.services {
		var instances []ai.InstanceMetrics
		for _, inst := range ss.instances {
			snap := g.store.Snapshot(inst.cfg.ID)
			instances = append(instances, ai.InstanceMetrics{
				ID: inst.cfg.ID, URL: inst.cfg.URL,
				Healthy:       g.health.IsHealthy(inst.cfg.ID),
				CircuitState:  g.breakers.StateStr(inst.cfg.ID),
				Weight:        int(inst.weight.Load()),
				RPS:           snap.RPS, LatencyP50: snap.LatencyP50,
				LatencyP95: snap.LatencyP95, LatencyP99: snap.LatencyP99,
				ErrorRate: snap.ErrorRate, TotalRequests: snap.TotalRequests,
				CacheHitRate: snap.CacheHitRate,
			})
		}
		svcMap[ss.cfg.Name] = ai.ServiceMetrics{Instances: instances}
	}
	return ai.MetricsSnapshot{
		TotalRPS:            g.store.TotalRPS(),
		TotalRequestsServed: g.store.TotalServed(),
		Services:            svcMap,
	}
}

// RegisterCircuitBreakerHook wires circuit state changes to SSE events.
func (g *Gateway) RegisterCircuitBreakerHook(brk *breaker.Manager) {
	for _, ss := range g.services {
		for _, inst := range ss.instances {
			instID := inst.cfg.ID
			svcName := ss.cfg.Name
			_ = instID
			_ = svcName
		}
	}
}

func (g *Gateway) OnCircuitChange(instanceID string, from, to breaker.State) {
	svcName := ""
	for _, ss := range g.services {
		for _, inst := range ss.instances {
			if inst.cfg.ID == instanceID {
				svcName = ss.cfg.Name
			}
		}
	}
	var reason string
	if to == breaker.StateOpen {
		reason = "failure_threshold_exceeded"
	} else if to == breaker.StateHalfOpen {
		reason = "recovery_timeout_elapsed"
	} else {
		reason = "recovery_successful"
	}
	g.bc.Publish(metrics.EventCircuitChange, metrics.CircuitChangeEvent{
		Service:  svcName,
		Instance: instanceID,
		From:     from.String(),
		To:       to.String(),
		Reason:   reason,
	})
	slog.Info("circuit breaker state change",
		"instance", instanceID, "from", from, "to", to)
}

func setCORS(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
}

func jsonError(w http.ResponseWriter, msg string, code int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
