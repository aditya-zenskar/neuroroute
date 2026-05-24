package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/prometheus/client_golang/prometheus/promhttp"
	"github.com/redis/go-redis/v9"

	"github.com/neuroroute/gateway/internal/ai"
	"github.com/neuroroute/gateway/internal/breaker"
	"github.com/neuroroute/gateway/internal/cache"
	"github.com/neuroroute/gateway/internal/config"
	"github.com/neuroroute/gateway/internal/health"
	"github.com/neuroroute/gateway/internal/limiter"
	"github.com/neuroroute/gateway/internal/metrics"
	"github.com/neuroroute/gateway/internal/proxy"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	})))

	cfgPath := "config.yaml"
	if v := os.Getenv("CONFIG_PATH"); v != "" {
		cfgPath = v
	}
	cfg, err := config.Load(cfgPath)
	if err != nil {
		slog.Error("failed to load config", "err", err)
		os.Exit(1)
	}

	rdb := redis.NewClient(&redis.Options{Addr: cfg.Redis.Addr})
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	if err := rdb.Ping(ctx).Err(); err != nil {
		slog.Warn("redis unavailable at startup — rate limiting and caching will be degraded", "err", err)
	}
	cancel()

	store := metrics.NewStore()
	bc := metrics.NewBroadcaster()

	// Build the circuit-breaker-change handler before the gateway exists.
	// We'll wire it below after creating the gateway.
	var gw *proxy.Gateway

	brk := breaker.NewManager(func(instanceID string, from, to breaker.State) {
		if gw != nil {
			gw.OnCircuitChange(instanceID, from, to)
		}
	})

	lim := limiter.New(rdb)
	cch := cache.New(rdb)
	hc := health.New()
	aiClient := ai.New(cfg.AIService.URL)

	// Register instances with circuit breaker manager and metrics store.
	var healthInstances []health.Instance
	for _, svc := range cfg.Services {
		for _, inst := range svc.Instances {
			brk.Register(inst.ID, svc.CircuitBreaker)
			store.Register(inst.ID)
			healthInstances = append(healthInstances, health.Instance{
				ID: inst.ID, URL: inst.URL,
			})
		}
	}

	gw = proxy.New(cfg, brk, lim, cch, hc, store, bc, aiClient)

	// Start background workers.
	hc.Start(healthInstances)

	appCtx, appCancel := context.WithCancel(context.Background())
	defer appCancel()

	go gw.MetricsLoop(appCtx)
	go gw.PollAI(appCtx)

	// HTTP router.
	mux := http.NewServeMux()
	mux.HandleFunc("/gateway/health", gw.HandleHealth)
	mux.HandleFunc("/gateway/status", gw.HandleStatus)
	mux.HandleFunc("/gateway/events", gw.HandleSSE)
	mux.HandleFunc("/gateway/chaos", gw.HandleChaos)
	mux.Handle("/metrics", promhttp.Handler())
	mux.HandleFunc("/", recovery(gw.HandleProxy))

	addr := fmt.Sprintf(":%d", cfg.Server.Port)
	srv := &http.Server{
		Addr:         addr,
		Handler:      mux,
		ReadTimeout:  30 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	go func() {
		slog.Info("NeuroRoute Gateway starting", "addr", addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGTERM, syscall.SIGINT)
	<-sig

	slog.Info("shutting down gracefully")
	appCancel()
	shutCtx, shutCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutCancel()
	srv.Shutdown(shutCtx)
}

func recovery(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if err := recover(); err != nil {
				slog.Error("panic recovered", "err", err, "path", r.URL.Path)
				http.Error(w, `{"error":"internal server error"}`, http.StatusInternalServerError)
			}
		}()
		next(w, r)
	}
}
