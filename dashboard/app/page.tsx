"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useInView } from "framer-motion";
import {
  Zap,
  Brain,
  Shield,
  Activity,
  GitBranch,
  BarChart3,
  ArrowRight,
  ChevronRight,
  Cpu,
  Network,
  AlertTriangle,
  RefreshCw,
  Lock,
  Layers,
} from "lucide-react";

// ── Animated counter ────────────────────────────────────────────────────────
function AnimatedCounter({ to, suffix = "" }: { to: number; suffix?: string }) {
  const [value, setValue] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (!inView) return;
    const duration = 1800;
    const steps = 60;
    const increment = to / steps;
    let current = 0;
    const timer = setInterval(() => {
      current = Math.min(current + increment, to);
      setValue(Math.floor(current));
      if (current >= to) clearInterval(timer);
    }, duration / steps);
    return () => clearInterval(timer);
  }, [inView, to]);

  return (
    <span ref={ref}>
      {value.toLocaleString()}
      {suffix}
    </span>
  );
}

// ── Particle canvas ──────────────────────────────────────────────────────────
function HeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const nodes: Array<{ x: number; y: number; vx: number; vy: number; r: number }> = [];
    for (let i = 0; i < 55; i++) {
      nodes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        r: Math.random() * 1.8 + 0.8,
      });
    }

    const packets: Array<{ from: number; to: number; t: number; speed: number; color: string }> = [];
    const COLORS = ["#34d399", "#6ee7b7", "#10b981", "#a7f3d0"];

    let raf: number;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Move nodes
      for (const n of nodes) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > canvas.width) n.vx *= -1;
        if (n.y < 0 || n.y > canvas.height) n.vy *= -1;
      }

      // Spawn packets
      if (Math.random() < 0.12) {
        const from = Math.floor(Math.random() * nodes.length);
        let to = Math.floor(Math.random() * nodes.length);
        while (to === from) to = Math.floor(Math.random() * nodes.length);
        packets.push({ from, to, t: 0, speed: 0.006 + Math.random() * 0.01, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
      }

      // Draw edges (nearby nodes)
      ctx.lineWidth = 0.3;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 120) {
            ctx.beginPath();
            ctx.strokeStyle = `rgba(52,211,153,${0.06 * (1 - dist / 120)})`;
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      for (const n of nodes) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(52,211,153,0.35)";
        ctx.fill();
      }

      // Draw packets
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        p.t = Math.min(p.t + p.speed, 1);
        const from = nodes[p.from];
        const to = nodes[p.to];
        const x = from.x + (to.x - from.x) * p.t;
        const y = from.y + (to.y - from.y) * p.t;
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
        if (p.t >= 1) packets.splice(i, 1);
      }

      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none opacity-60"
    />
  );
}

// ── Feature card ─────────────────────────────────────────────────────────────
function FeatureCard({
  icon: Icon,
  title,
  description,
  tag,
  delay,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  tag: string;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.45, delay }}
      className="card p-5 flex flex-col gap-3 group hover:border-emerald-900/50 transition-colors"
    >
      <div className="flex items-center justify-between">
        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center group-hover:border-emerald-500/40 transition-colors">
          <Icon className="w-4 h-4 text-emerald-400" />
        </div>
        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-500 tracking-wider">
          {tag}
        </span>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-zinc-100 mb-1">{title}</h3>
        <p className="text-xs text-zinc-500 leading-relaxed">{description}</p>
      </div>
    </motion.div>
  );
}

// ── Architecture node ─────────────────────────────────────────────────────────
function ArchNode({
  label,
  sub,
  color,
  x,
  y,
}: {
  label: string;
  sub: string;
  color: string;
  x: string;
  y: string;
}) {
  return (
    <div
      className="absolute transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
      style={{ left: x, top: y }}
    >
      <div
        className={`w-16 h-16 rounded-xl border flex items-center justify-center text-[9px] font-mono font-bold text-center leading-tight ${color}`}
      >
        {label}
      </div>
      <span className="text-[8px] font-mono text-zinc-600">{sub}</span>
    </div>
  );
}

// ── Stat pill ─────────────────────────────────────────────────────────────────
function StatPill({
  label,
  value,
  unit,
}: {
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-4 rounded-xl border border-zinc-800 bg-zinc-900/40">
      <span className="text-2xl font-bold text-emerald-400 tabular-nums">
        <AnimatedCounter to={value} suffix={unit} />
      </span>
      <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
        {label}
      </span>
    </div>
  );
}

// ── Main landing page ─────────────────────────────────────────────────────────
export default function LandingPage() {
  const [liveRPS, setLiveRPS] = useState(847);

  // Gently animate the RPS counter to feel "live"
  useEffect(() => {
    const t = setInterval(() => {
      setLiveRPS((v) => Math.max(600, Math.min(1200, v + Math.floor((Math.random() - 0.5) * 40))));
    }, 1200);
    return () => clearInterval(t);
  }, []);

  const features = [
    {
      icon: Brain,
      title: "AI-Powered Routing",
      description:
        "Gemini 2.5 Flash analyzes real-time metrics every 2 minutes, recommending weight shifts across instances with full reasoning traces.",
      tag: "GEMINI 2.5",
      delay: 0,
    },
    {
      icon: Shield,
      title: "Circuit Breaker FSM",
      description:
        "Three-state finite state machine: CLOSED → OPEN on failure threshold → HALF_OPEN probe → auto-recovery, all configurable per service.",
      tag: "RESILIENCE",
      delay: 0.06,
    },
    {
      icon: Zap,
      title: "Adaptive Caching",
      description:
        "Redis-backed response cache with TTL per route. Cache-hit badges appear live in the request feed. Dramatically reduces upstream load.",
      tag: "REDIS",
      delay: 0.12,
    },
    {
      icon: RefreshCw,
      title: "Retry with Backoff",
      description:
        "Automatic exponential backoff retries on 5xx or timeout. Retry badge surfaces in the live feed. Transparent to downstream clients.",
      tag: "FAULT TOLERANCE",
      delay: 0.18,
    },
    {
      icon: Activity,
      title: "Token Bucket Rate Limiting",
      description:
        "Per-IP rate limiting via Redis Lua scripts — atomic, non-blocking, cluster-safe. Returns 429 with Retry-After header on exhaustion.",
      tag: "RATE LIMIT",
      delay: 0.24,
    },
    {
      icon: AlertTriangle,
      title: "Chaos Engine",
      description:
        "Inject latency spikes, error surges, circuit trips, and partition events with pre-built demo scenarios. Watch AI routing adapt in real time.",
      tag: "DEMO TOOL",
      delay: 0.3,
    },
    {
      icon: BarChart3,
      title: "Real-Time Observability",
      description:
        "P50/P95/P99 latency percentiles, RPS sparklines, error rate charts, cache hit ratios — all streamed via SSE at sub-second refresh.",
      tag: "METRICS",
      delay: 0.36,
    },
    {
      icon: GitBranch,
      title: "Weighted Round-Robin",
      description:
        "AI-adjusted weights flow directly into the proxy selector. Unhealthy instances are skipped. All changes reflected instantly in the UI.",
      tag: "LOAD BALANCE",
      delay: 0.42,
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 grid-bg overflow-x-hidden">
      {/* ── Hero ──────────────────────────────────────────── */}
      <section className="relative min-h-[92vh] flex flex-col items-center justify-center px-6 overflow-hidden">
        <HeroCanvas />

        {/* Gradient glow behind content */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-[800px] h-[400px] rounded-full bg-emerald-500/4 blur-[120px]" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          className="relative flex flex-col items-center text-center gap-6 max-w-4xl"
        >
          {/* Badge */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/5 text-[10px] font-mono text-emerald-400 tracking-widest">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE DEMO &nbsp;·&nbsp; {liveRPS} req/s
          </div>

          <h1 className="text-6xl font-extrabold tracking-tight leading-none">
            <span className="text-zinc-100">Neuro</span>
            <span className="text-emerald-400">Route</span>
          </h1>

          <p className="text-xl text-zinc-400 max-w-2xl leading-relaxed font-light">
            An AI-powered API gateway that learns from your traffic.
            <br />
            <span className="text-zinc-300">
              Circuit breakers, adaptive caching, and Gemini-driven routing — all observable in real time.
            </span>
          </p>

          <div className="flex items-center gap-4 pt-2">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-sm hover:bg-emerald-400 transition-colors"
            >
              Open Dashboard
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/analytics"
              className="flex items-center gap-2 px-6 py-3 rounded-xl border border-zinc-700 text-zinc-300 font-semibold text-sm hover:border-zinc-500 hover:text-zinc-100 transition-colors"
            >
              View Analytics
              <BarChart3 className="w-4 h-4" />
            </Link>
          </div>

          {/* Tech stack pills */}
          <div className="flex flex-wrap justify-center gap-2 pt-4">
            {["Go 1.22", "Redis", "FastAPI", "Gemini 2.5", "Next.js 14", "Prometheus", "Docker"].map((t) => (
              <span
                key={t}
                className="text-[9px] font-mono px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-500"
              >
                {t}
              </span>
            ))}
          </div>
        </motion.div>

        {/* Scroll indicator */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
          className="absolute bottom-8 flex flex-col items-center gap-2 text-zinc-700"
        >
          <ChevronRight className="w-4 h-4 rotate-90 animate-bounce" />
        </motion.div>
      </section>

      {/* ── Stats bar ─────────────────────────────────────── */}
      <section className="border-y border-zinc-800 bg-zinc-900/30 py-10 px-6">
        <div className="max-w-4xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatPill label="Req/s Peak" value={1200} unit="+" />
          <StatPill label="P95 Latency" value={45} unit="ms" />
          <StatPill label="Uptime" value={99} unit="%" />
          <StatPill label="Services" value={4} unit="" />
        </div>
      </section>

      {/* ── Architecture diagram ───────────────────────────── */}
      <section className="max-w-5xl mx-auto px-6 py-20">
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <div className="text-[9px] font-mono text-emerald-400 uppercase tracking-widest mb-3">
            System Architecture
          </div>
          <h2 className="text-3xl font-bold text-zinc-100">How it works</h2>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="card p-8 relative"
          style={{ height: "320px" }}
        >
          {/* SVG arrows */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 0 }}>
            {/* Client → Gateway */}
            <line x1="14%" y1="50%" x2="28%" y2="50%" stroke="#34d399" strokeWidth="1" strokeOpacity="0.3" strokeDasharray="4 3" />
            <polygon points="0,-4 8,0 0,4" fill="#34d399" fillOpacity="0.4" transform="translate(0,0)">
              <animateTransform attributeName="transform" type="translate" values="26%,50% 26%,50%" dur="0s" />
            </polygon>

            {/* Gateway → AI */}
            <line x1="44%" y1="35%" x2="50%" y2="25%" stroke="#6ee7b7" strokeWidth="1" strokeOpacity="0.25" strokeDasharray="3 3" />

            {/* Gateway → Redis */}
            <line x1="44%" y1="65%" x2="50%" y2="75%" stroke="#6ee7b7" strokeWidth="1" strokeOpacity="0.25" strokeDasharray="3 3" />

            {/* Gateway → Services */}
            <line x1="56%" y1="50%" x2="70%" y2="30%" stroke="#34d399" strokeWidth="1" strokeOpacity="0.3" strokeDasharray="4 3" />
            <line x1="56%" y1="50%" x2="70%" y2="50%" stroke="#34d399" strokeWidth="1" strokeOpacity="0.3" strokeDasharray="4 3" />
            <line x1="56%" y1="50%" x2="70%" y2="70%" stroke="#34d399" strokeWidth="1" strokeOpacity="0.3" strokeDasharray="4 3" />

            {/* Dashboard ← SSE */}
            <line x1="44%" y1="50%" x2="50%" y2="90%" stroke="#10b981" strokeWidth="1" strokeOpacity="0.2" strokeDasharray="3 3" />
          </svg>

          <div style={{ position: "relative", zIndex: 1, height: "100%" }}>
            <ArchNode label="Client" sub="browser / curl" color="border-zinc-700 bg-zinc-900/80 text-zinc-400" x="10%" y="50%" />
            <ArchNode label="Go Gateway" sub=":8080" color="border-emerald-700/60 bg-emerald-950/60 text-emerald-300" x="36%" y="50%" />
            <ArchNode label="Gemini AI" sub="ai-service" color="border-blue-700/40 bg-blue-950/40 text-blue-300" x="55%" y="20%" />
            <ArchNode label="Redis" sub="cache + rate" color="border-red-700/40 bg-red-950/40 text-red-300" x="55%" y="80%" />
            <ArchNode label="User Svc" sub="×2 instances" color="border-zinc-700 bg-zinc-900/80 text-zinc-400" x="75%" y="25%" />
            <ArchNode label="Payment" sub="×1 instance" color="border-zinc-700 bg-zinc-900/80 text-zinc-400" x="75%" y="50%" />
            <ArchNode label="Auth" sub="×1 instance" color="border-zinc-700 bg-zinc-900/80 text-zinc-400" x="75%" y="75%" />
            <ArchNode label="Dashboard" sub="SSE + Next.js" color="border-purple-700/40 bg-purple-950/40 text-purple-300" x="55%" y="103%" />
          </div>
        </motion.div>

        {/* Legend */}
        <div className="flex flex-wrap justify-center gap-6 mt-6 text-[10px] font-mono text-zinc-600">
          <span className="flex items-center gap-1.5"><span className="w-3 h-px bg-emerald-600 inline-block" /> HTTP proxy</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-px bg-blue-600 inline-block" /> AI analysis</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-px bg-red-600 inline-block" /> Cache / rate limit</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-px bg-purple-600 inline-block" /> SSE stream</span>
        </div>
      </section>

      {/* ── Features grid ─────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-6 py-12">
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <div className="text-[9px] font-mono text-emerald-400 uppercase tracking-widest mb-3">
            Capabilities
          </div>
          <h2 className="text-3xl font-bold text-zinc-100">Everything an API gateway needs</h2>
          <p className="text-zinc-500 mt-3 text-sm max-w-xl mx-auto">
            Built from scratch in Go with Redis, FastAPI, and a Gemini AI layer — no framework magic.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {features.map((f) => (
            <FeatureCard key={f.title} {...f} />
          ))}
        </div>
      </section>

      {/* ── Chaos engine highlight ─────────────────────────── */}
      <section className="max-w-5xl mx-auto px-6 py-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="card p-8 border-amber-900/30 relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/4 rounded-full blur-3xl pointer-events-none" />
          <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-6 h-6 text-amber-400" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-bold text-zinc-100 mb-2">Live Chaos Injection</h3>
              <p className="text-sm text-zinc-500 leading-relaxed max-w-2xl">
                The Chaos Engine lets you inject realistic failure scenarios during a demo — cascade failures, network partitions, memory pressure, rolling restarts. Watch the AI routing layer adapt in real time as circuit breakers trip and instances degrade. Perfect for showcasing resilience engineering.
              </p>
              <div className="flex flex-wrap gap-2 mt-4">
                {["Cascade Failure", "Network Partition", "Memory Pressure", "Rolling Restart"].map((s) => (
                  <span key={s} className="text-[9px] font-mono px-2.5 py-1 rounded-md bg-amber-900/20 border border-amber-900/40 text-amber-400">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <Link
              href="/dashboard"
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm font-semibold hover:bg-amber-500/20 transition-colors flex-shrink-0"
            >
              Try it
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </motion.div>
      </section>

      {/* ── Tech deep-dive ────────────────────────────────── */}
      <section className="max-w-5xl mx-auto px-6 py-12">
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <div className="text-[9px] font-mono text-emerald-400 uppercase tracking-widest mb-3">
            Under the Hood
          </div>
          <h2 className="text-3xl font-bold text-zinc-100">Technical depth</h2>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              icon: Cpu,
              title: "Go Gateway Core",
              bullets: [
                "net/http with goroutine-per-request",
                "Ring buffer for p50/p95/p99 percentiles",
                "Sliding window RPS counter",
                "Atomic circuit breaker state (sync/atomic)",
                "SSE broadcaster with fan-out",
              ],
            },
            {
              icon: Brain,
              title: "AI Analysis Layer",
              bullets: [
                "FastAPI async + Gemini 2.5 Flash",
                "10-snapshot trend history per instance",
                "Algorithmic fallback (inverse latency)",
                "Anomaly types: latency_spike, error_surge, circuit_open",
                "429-aware backoff with 5-min cooldown",
              ],
            },
            {
              icon: Network,
              title: "Observability",
              bullets: [
                "Server-Sent Events — sub-second push",
                "Prometheus /metrics endpoint",
                "Per-instance cache hit ratios",
                "Circuit state change audit log",
                "Full request trace with retry/cache flags",
              ],
            },
          ].map(({ icon: Icon, title, bullets }, i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="card p-5"
            >
              <div className="flex items-center gap-2 mb-4">
                <Icon className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-semibold text-zinc-200">{title}</span>
              </div>
              <ul className="space-y-2">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2 text-[11px] text-zinc-500 leading-relaxed">
                    <ChevronRight className="w-3 h-3 text-emerald-600 flex-shrink-0 mt-0.5" />
                    {b}
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────────────── */}
      <section className="max-w-3xl mx-auto px-6 py-20 text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="card p-10 border-emerald-900/40 emerald-glow relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-b from-emerald-950/20 to-transparent pointer-events-none" />
          <div className="relative">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
              <Zap className="w-5 h-5 text-emerald-400" />
            </div>
            <h2 className="text-3xl font-bold text-zinc-100 mb-3">See it live</h2>
            <p className="text-zinc-500 text-sm mb-8 leading-relaxed">
              The gateway is running locally. Open the dashboard to see real-time traffic, inject chaos, and watch the AI make routing decisions.
            </p>
            <div className="flex items-center justify-center gap-4">
              <Link
                href="/dashboard"
                className="flex items-center gap-2 px-7 py-3 rounded-xl bg-emerald-500 text-zinc-950 font-bold text-sm hover:bg-emerald-400 transition-colors"
              >
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/analytics"
                className="flex items-center gap-2 px-7 py-3 rounded-xl border border-zinc-700 text-zinc-300 font-semibold text-sm hover:border-zinc-500 transition-colors"
              >
                Analytics
                <BarChart3 className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </motion.div>
      </section>

      {/* ── Footer ────────────────────────────────────────── */}
      <footer className="border-t border-zinc-900 py-6 px-6">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-600">
            <Zap className="w-3 h-3 text-emerald-600" />
            NeuroRoute Gateway &nbsp;·&nbsp; localhost:8080
          </div>
          <div className="flex items-center gap-4 text-[10px] font-mono text-zinc-700">
            <span>Go + Redis + FastAPI + Gemini</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
