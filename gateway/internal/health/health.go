package health

import (
	"context"
	"log/slog"
	"net/http"
	"sync"
	"time"
)

type Checker struct {
	mu      sync.RWMutex
	healthy map[string]bool
	client  *http.Client
}

func New() *Checker {
	return &Checker{
		healthy: make(map[string]bool),
		client: &http.Client{
			Timeout: 3 * time.Second,
		},
	}
}

type Instance struct {
	ID  string
	URL string
}

func (c *Checker) Start(instances []Instance) {
	for _, inst := range instances {
		c.mu.Lock()
		c.healthy[inst.ID] = true
		c.mu.Unlock()
		go c.watch(inst)
	}
}

func (c *Checker) watch(inst Instance) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		c.check(inst)
	}
}

func (c *Checker) check(inst Instance) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, inst.URL+"/health", nil)
	if err != nil {
		c.setHealthy(inst.ID, false)
		return
	}
	resp, err := c.client.Do(req)
	if err != nil {
		c.setHealthy(inst.ID, false)
		slog.Warn("health check failed", "instance", inst.ID, "err", err)
		return
	}
	resp.Body.Close()
	healthy := resp.StatusCode < 500
	c.setHealthy(inst.ID, healthy)
}

func (c *Checker) setHealthy(id string, healthy bool) {
	c.mu.Lock()
	prev := c.healthy[id]
	c.healthy[id] = healthy
	c.mu.Unlock()
	if prev != healthy {
		slog.Info("instance health changed", "instance", id, "healthy", healthy)
	}
}

func (c *Checker) IsHealthy(id string) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	v, ok := c.healthy[id]
	return !ok || v
}
