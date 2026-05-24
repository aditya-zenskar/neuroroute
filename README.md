# NeuroRoute Gateway

AI-powered API gateway with predictive traffic routing, circuit breakers, and real-time visualization.

## Quick Start

```bash
# 1. Set your Gemini API key (optional — works in algorithmic fallback without it)
cp .env.example .env
echo "GEMINI_API_KEY=your_key" >> .env

# 2. Start everything
docker-compose up --build

# 3. Open the dashboard
open http://localhost:3000
```

## Architecture

```
[Load Simulator] → [Go Gateway :8080]
                          ↓ gRPC-style calls
                   [AI Service :8001] ← Gemini 2.5 Flash
                          ↓
              [User Svc x2] [Payment Svc] [Auth Svc]
                          ↓
                     [Redis :6379]
                     [Prometheus :9090]
                     [Dashboard :3000]
```

## Services

| Service | Port | Description |
|---------|------|-------------|
| Gateway | 8080 | Go reverse proxy + AI routing |
| AI Service | 8001 | FastAPI + Gemini analyzer |
| Dashboard | 3000 | Next.js real-time UI |
| Prometheus | 9090 | Metrics scraping |
| User Service ×2 | 9001 | Mock user API |
| Payment Service | 9002 | Mock payment API |
| Auth Service | 9003 | Mock auth API |

## Gateway API

```bash
# Health
curl http://localhost:8080/gateway/health

# Status (all service states)
curl http://localhost:8080/gateway/status

# Live SSE stream
curl -N http://localhost:8080/gateway/events

# Inject chaos (latency)
curl -X POST http://localhost:8080/gateway/chaos \
  -H "Content-Type: application/json" \
  -d '{"service_id":"user-1","type":"latency","value":500,"duration":30}'

# Inject chaos (errors)
curl -X POST http://localhost:8080/gateway/chaos \
  -H "Content-Type: application/json" \
  -d '{"service_id":"payment-1","type":"error","value":50,"duration":30}'

# Kill a service
curl -X POST http://localhost:8080/gateway/chaos \
  -H "Content-Type: application/json" \
  -d '{"service_id":"user-2","type":"down","value":0,"duration":60}'

# Clear all chaos
curl -X DELETE http://localhost:8080/gateway/chaos
```

## Mock API Endpoints

```bash
# Users
curl http://localhost:8080/users
curl http://localhost:8080/users/1

# Payments
curl -X POST http://localhost:8080/payments/charge \
  -H "Content-Type: application/json" \
  -d '{"user_id":1,"amount":99.99,"currency":"USD"}'
curl http://localhost:8080/payments/history

# Auth
curl -X POST http://localhost:8080/auth/token \
  -H "Content-Type: application/json" \
  -d '{"username":"demo","password":"demo"}'
```

## Demo Walkthrough

1. **Open the dashboard** — see real-time particle traffic flow
2. **Start the load simulator** — ramp up to 500+ RPS using the dashboard slider
3. **Inject latency** — use Chaos Engine to add 500ms to user-service-1, watch Gemini shift weights to user-service-2
4. **Trip a circuit breaker** — inject 80% errors, watch the circuit breaker ring animate to OPEN state
5. **Kill a service** — take user-service-2 down, watch failover to user-service-1 automatically
6. **Watch AI insights** — Gemini explains each routing decision in natural language

## Features

- **Weighted Load Balancing** — AI-adjusted routing weights per instance
- **Circuit Breaker** — CLOSED → OPEN → HALF_OPEN state machine with recovery
- **Rate Limiting** — Redis token bucket per service per client IP
- **Adaptive Cache** — TTL-based GET response caching in Redis
- **Health Checks** — Background goroutine checks every 5s
- **Retry Logic** — 3 retries with exponential backoff on 5xx responses
- **Chaos Engine** — Inject latency, errors, or kill services from the dashboard
- **Real-time SSE** — Dashboard receives live metrics, requests, AI insights
- **Prometheus Metrics** — Full instrumentation at /metrics

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Gateway | Go 1.22, net/http, Redis |
| AI Router | Python 3.11, FastAPI, Gemini 2.5 Flash |
| Dashboard | Next.js 14, Tailwind CSS, Framer Motion, Recharts |
| State Store | Redis 7 |
| Metrics | Prometheus |
| Containers | Docker Compose |
