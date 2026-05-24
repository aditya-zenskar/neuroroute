package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"github.com/redis/go-redis/v9"
)

type CachedResponse struct {
	StatusCode int               `json:"status"`
	Headers    map[string]string `json:"headers"`
	Body       []byte            `json:"body"`
}

type CacheStats struct {
	Hits   int64
	Misses int64
}

type Cache struct {
	rdb    *redis.Client
	hits   atomic.Int64
	misses atomic.Int64
}

func New(rdb *redis.Client) *Cache {
	return &Cache{rdb: rdb}
}

func key(method, path string) string {
	return fmt.Sprintf("cache:%s:%s", method, strings.TrimRight(path, "/"))
}

func (c *Cache) Get(ctx context.Context, method, path string) (*CachedResponse, bool) {
	data, err := c.rdb.Get(ctx, key(method, path)).Bytes()
	if err != nil {
		c.misses.Add(1)
		return nil, false
	}
	var resp CachedResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		c.misses.Add(1)
		return nil, false
	}
	c.hits.Add(1)
	return &resp, true
}

func (c *Cache) Set(ctx context.Context, method, path string, resp *CachedResponse, ttl time.Duration) {
	if ttl <= 0 {
		return
	}
	data, err := json.Marshal(resp)
	if err != nil {
		return
	}
	c.rdb.Set(ctx, key(method, path), data, ttl)
}

func (c *Cache) Stats() CacheStats {
	return CacheStats{
		Hits:   c.hits.Load(),
		Misses: c.misses.Load(),
	}
}

func (c *Cache) HitRate() float64 {
	hits := c.hits.Load()
	misses := c.misses.Load()
	total := hits + misses
	if total == 0 {
		return 0
	}
	return float64(hits) / float64(total)
}
