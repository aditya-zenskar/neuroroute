package metrics

import (
	"math"
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

// ringBuffer stores the last N float64 values for percentile calculations.
type ringBuffer struct {
	data  []float64
	pos   int
	count int
	mu    sync.Mutex
}

func newRingBuffer(size int) *ringBuffer {
	return &ringBuffer{data: make([]float64, size)}
}

func (r *ringBuffer) Add(v float64) {
	r.mu.Lock()
	r.data[r.pos%len(r.data)] = v
	r.pos++
	if r.count < len(r.data) {
		r.count++
	}
	r.mu.Unlock()
}

func (r *ringBuffer) Percentile(p float64) float64 {
	r.mu.Lock()
	n := r.count
	if n == 0 {
		r.mu.Unlock()
		return 0
	}
	snapshot := make([]float64, n)
	copy(snapshot, r.data[:n])
	r.mu.Unlock()

	sort.Float64s(snapshot)
	idx := int(math.Ceil(p/100.0*float64(n))) - 1
	if idx < 0 {
		idx = 0
	}
	return snapshot[idx]
}

// slidingWindow tracks request count over the last second for RPS calculation.
type slidingWindow struct {
	mu        sync.Mutex
	timestamps []time.Time
}

func (w *slidingWindow) Add() {
	now := time.Now()
	w.mu.Lock()
	w.timestamps = append(w.timestamps, now)
	w.mu.Unlock()
}

func (w *slidingWindow) RPS() float64 {
	cutoff := time.Now().Add(-time.Second)
	w.mu.Lock()
	// Trim old entries.
	i := 0
	for i < len(w.timestamps) && w.timestamps[i].Before(cutoff) {
		i++
	}
	w.timestamps = w.timestamps[i:]
	count := len(w.timestamps)
	w.mu.Unlock()
	return float64(count)
}

// InstanceStats holds per-instance rolling metrics.
type InstanceStats struct {
	latencies  *ringBuffer
	window     slidingWindow
	total      atomic.Int64
	errors     atomic.Int64
	cacheHits  atomic.Int64
	cacheTotal atomic.Int64
}

func newInstanceStats() *InstanceStats {
	return &InstanceStats{
		latencies: newRingBuffer(1000),
	}
}

func (s *InstanceStats) RecordRequest(latencyMs float64, isError, cached bool) {
	s.latencies.Add(latencyMs)
	s.window.Add()
	s.total.Add(1)
	if isError {
		s.errors.Add(1)
	}
	s.cacheTotal.Add(1)
	if cached {
		s.cacheHits.Add(1)
	}
}

func (s *InstanceStats) Snapshot() InstanceSnapshot {
	total := s.total.Load()
	errors := s.errors.Load()
	cacheHits := s.cacheHits.Load()
	cacheTotal := s.cacheTotal.Load()

	var errorRate float64
	if total > 0 {
		errorRate = float64(errors) / float64(total)
	}
	var cacheHitRate float64
	if cacheTotal > 0 {
		cacheHitRate = float64(cacheHits) / float64(cacheTotal)
	}
	return InstanceSnapshot{
		RPS:           s.window.RPS(),
		LatencyP50:    s.latencies.Percentile(50),
		LatencyP95:    s.latencies.Percentile(95),
		LatencyP99:    s.latencies.Percentile(99),
		ErrorRate:     errorRate,
		TotalRequests: total,
		CacheHitRate:  cacheHitRate,
	}
}

type InstanceSnapshot struct {
	RPS           float64
	LatencyP50    float64
	LatencyP95    float64
	LatencyP99    float64
	ErrorRate     float64
	TotalRequests int64
	CacheHitRate  float64
}

// Store holds metrics for all instances and tracks aggregate totals.
type Store struct {
	mu           sync.RWMutex
	instances    map[string]*InstanceStats
	totalServed  atomic.Int64
}

func NewStore() *Store {
	return &Store{instances: make(map[string]*InstanceStats)}
}

func (s *Store) Register(instanceID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.instances[instanceID] = newInstanceStats()
}

func (s *Store) Record(instanceID string, latencyMs float64, isError, cached bool) {
	s.mu.RLock()
	inst := s.instances[instanceID]
	s.mu.RUnlock()
	if inst == nil {
		return
	}
	inst.RecordRequest(latencyMs, isError, cached)
	s.totalServed.Add(1)
}

func (s *Store) Snapshot(instanceID string) InstanceSnapshot {
	s.mu.RLock()
	inst := s.instances[instanceID]
	s.mu.RUnlock()
	if inst == nil {
		return InstanceSnapshot{}
	}
	return inst.Snapshot()
}

func (s *Store) TotalServed() int64 {
	return s.totalServed.Load()
}

func (s *Store) TotalRPS() float64 {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var total float64
	for _, inst := range s.instances {
		total += inst.window.RPS()
	}
	return total
}
