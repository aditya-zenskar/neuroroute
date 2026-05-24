package limiter

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// Lua script for token bucket rate limiting.
// KEYS[1] = bucket key
// ARGV[1] = max tokens (burst), ARGV[2] = refill rate (tokens/s), ARGV[3] = now (unix ms)
var luaScript = redis.NewScript(`
local key = KEYS[1]
local burst = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])

local data = redis.call("HMGET", key, "tokens", "last_refill")
local tokens = tonumber(data[1]) or burst
local last_refill = tonumber(data[2]) or now

local elapsed = (now - last_refill) / 1000.0
local new_tokens = math.min(burst, tokens + elapsed * rate)

if new_tokens >= 1 then
    redis.call("HMSET", key, "tokens", new_tokens - 1, "last_refill", now)
    redis.call("EXPIRE", key, 60)
    return 1
else
    redis.call("HMSET", key, "tokens", new_tokens, "last_refill", now)
    redis.call("EXPIRE", key, 60)
    return 0
end
`)

type Limiter struct {
	rdb *redis.Client
}

func New(rdb *redis.Client) *Limiter {
	return &Limiter{rdb: rdb}
}

func (l *Limiter) Allow(ctx context.Context, serviceID, clientIP string, rps, burst int) bool {
	key := fmt.Sprintf("ratelimit:%s:%s", serviceID, clientIP)
	now := time.Now().UnixMilli()
	result, err := luaScript.Run(ctx, l.rdb, []string{key},
		burst, rps, now,
	).Int()
	if err != nil {
		// If Redis is unavailable, allow the request.
		return true
	}
	return result == 1
}
