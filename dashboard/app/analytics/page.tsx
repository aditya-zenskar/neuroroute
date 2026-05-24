"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Activity, Zap, AlertTriangle, Shield, Database, TrendingUp } from "lucide-react";
import { useGatewayStream } from "../hooks/useGatewayStream";

// ── Helpers ──────────────────────────────────────────────────────────────────
function fmt(ts: number) {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}:${d.getSeconds().toString().padStart(2, "0")}`;
}

const EMERALD = "#34d399";
const AMBER = "#fbbf24";
const RED = "#f87171";
const BLUE = "#60a5fa";
const PURPLE = "#a78bfa";

const CHART_TOOLTIP = {
  contentStyle: {
    background: "#18181b",
    border: "1px solid #27272a",
    borderRadius: "8px",
    fontSize: "10px",
    fontFamily: "monospace",
    color: "#a1a1aa",
  },
};

// ── KPI card ─────────────────────────────────────────────────────────────────
function KPICard({
  label,
  value,
  unit,
  icon: Icon,
  trend,
  color,
}: {
  label: string;
  value: string | number;
  unit?: string;
  icon: React.ElementType;
  trend?: "up" | "down" | "flat";
  color: string;
}) {
  const trendColor = trend === "up" ? "text-emerald-400" : trend === "down" ? "text-red-400" : "text-zinc-500";
  const trendSym = trend === "up" ? "▲" : trend === "down" ? "▼" : "—";
  return (
    <div className="card p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest">{label}</span>
        <div className={`w-6 h-6 rounded-md flex items-center justify-center ${color}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="flex items-end gap-1.5">
        <span className="text-2xl font-bold tabular-nums text-zinc-100">{value}</span>
        {unit && <span className="text-xs font-mono text-zinc-500 mb-0.5">{unit}</span>}
      </div>
      {trend && <span className={`text-[9px] font-mono ${trendColor}`}>{trendSym} vs prev window</span>}
    </div>
  );
}

// ── Section header ────────────────────────────────────────────────────────────
function SectionHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-sm font-semibold text-zinc-200">{title}</h2>
      {sub && <p className="text-[10px] font-mono text-zinc-600 mt-0.5">{sub}</p>}
    </div>
  );
}

// ── Circuit event log ─────────────────────────────────────────────────────────
interface CircuitEvent {
  ts: number;
  instance: string;
  from: string;
  to: string;
}

const STATE_COLOR: Record<string, string> = {
  CLOSED: "text-emerald-400",
  OPEN: "text-red-400",
  HALF_OPEN: "text-amber-400",
};

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AnalyticsPage() {
  const { metrics, timeSeries, lastCircuitChange, requests } = useGatewayStream();
  const [circuitLog, setCircuitLog] = useState<CircuitEvent[]>([]);

  // Accumulate circuit change events
  useEffect(() => {
    if (!lastCircuitChange) return;
    setCircuitLog((prev) =>
      [
        { ts: Date.now(), instance: lastCircuitChange.instance, from: lastCircuitChange.from, to: lastCircuitChange.to },
        ...prev,
      ].slice(0, 40)
    );
  }, [lastCircuitChange]);

  // Derived KPIs from current metrics snapshot
  const allInstances = metrics
    ? Object.values(metrics.services).flatMap((s) => s.instances ?? [])
    : [];
  const avgLatency = allInstances.length
    ? Math.round(allInstances.reduce((a, i) => a + i.latency_p95, 0) / allInstances.length)
    : 0;
  const avgErrorRate = allInstances.length
    ? (allInstances.reduce((a, i) => a + i.error_rate, 0) / allInstances.length) * 100
    : 0;
  const avgCache = allInstances.length
    ? (allInstances.reduce((a, i) => a + i.cache_hit_rate, 0) / allInstances.length) * 100
    : 0;
  const openCircuits = allInstances.filter((i) => i.circuit_state === "OPEN").length;
  const halfOpen = allInstances.filter((i) => i.circuit_state === "HALF_OPEN").length;

  // Service breakdown for donut
  const serviceSlices = metrics
    ? Object.entries(metrics.services).map(([name, svc]) => ({
        name: name.replace("-service", ""),
        rps: (svc.instances ?? []).reduce((a, i) => a + i.rps, 0),
      }))
    : [];

  // Per-service latency bar data
  const latencyBars = metrics
    ? Object.entries(metrics.services).flatMap(([svcName, svc]) =>
        (svc.instances ?? []).map((inst) => ({
          id: inst.id,
          p50: inst.latency_p50,
          p95: inst.latency_p95,
          p99: inst.latency_p99,
        }))
      )
    : [];

  // Per-instance error rate bar
  const errorBars = allInstances.map((i) => ({
    id: i.id,
    rate: parseFloat((i.error_rate * 100).toFixed(2)),
  }));

  // Time series formatted
  const ts = timeSeries.map((p) => ({
    t: fmt(p.t),
    rps: Math.round(p.rps),
    latency: Math.round(p.latency_p95),
    errorPct: parseFloat((p.error_rate * 100).toFixed(3)),
  }));

  // Cache hit rate bars from instances
  const cacheBars = allInstances.map((i) => ({
    id: i.id,
    hit: parseFloat((i.cache_hit_rate * 100).toFixed(1)),
  }));

  // Request method distribution
  const methodCounts: Record<string, number> = {};
  for (const r of requests) {
    methodCounts[r.method] = (methodCounts[r.method] ?? 0) + 1;
  }
  const methodSlices = Object.entries(methodCounts).map(([method, count]) => ({ method, count }));

  const DONUT_COLORS = [EMERALD, BLUE, PURPLE, AMBER, RED];

  const kpiTrend = (idx: number): "up" | "down" | "flat" => {
    if (timeSeries.length < 6) return "flat";
    const half = Math.floor(timeSeries.length / 2);
    const first = timeSeries.slice(0, half);
    const second = timeSeries.slice(half);
    const avg = (arr: typeof timeSeries, key: keyof (typeof timeSeries)[0]) =>
      arr.reduce((a, p) => a + (p[key] as number), 0) / arr.length;
    if (idx === 0) return avg(second, "rps") > avg(first, "rps") ? "up" : "down";
    if (idx === 1) return avg(second, "latency_p95") < avg(first, "latency_p95") ? "up" : "down";
    if (idx === 2) return avg(second, "error_rate") < avg(first, "error_rate") ? "up" : "down";
    return "flat";
  };

  return (
    <div className="min-h-screen bg-zinc-950 grid-bg">
      {/* Page header */}
      <div className="border-b border-zinc-800 bg-zinc-950/80 px-6 py-4">
        <div className="max-w-screen-2xl mx-auto">
          <h1 className="text-sm font-bold text-zinc-100 tracking-wide uppercase font-mono">Analytics</h1>
          <p className="text-[10px] font-mono text-zinc-600 mt-0.5">Observability &amp; performance metrics — live stream</p>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-6 py-6 space-y-8">
        {/* ── KPI row ──────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"
        >
          <KPICard
            label="Total RPS"
            value={Math.round(metrics?.total_rps ?? 0)}
            unit="req/s"
            icon={Activity}
            color="bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
            trend={kpiTrend(0)}
          />
          <KPICard
            label="P95 Latency"
            value={avgLatency}
            unit="ms"
            icon={Zap}
            color="bg-blue-500/10 border-blue-500/20 text-blue-400"
            trend={kpiTrend(1)}
          />
          <KPICard
            label="Error Rate"
            value={avgErrorRate.toFixed(2)}
            unit="%"
            icon={AlertTriangle}
            color="bg-red-500/10 border-red-500/20 text-red-400"
            trend={kpiTrend(2)}
          />
          <KPICard
            label="Cache Hit"
            value={avgCache.toFixed(0)}
            unit="%"
            icon={Database}
            color="bg-purple-500/10 border-purple-500/20 text-purple-400"
          />
          <KPICard
            label="Open Circuits"
            value={openCircuits}
            icon={Shield}
            color="bg-amber-500/10 border-amber-500/20 text-amber-400"
          />
          <KPICard
            label="Total Served"
            value={(metrics?.total_requests_served ?? 0).toLocaleString()}
            icon={TrendingUp}
            color="bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
          />
        </motion.div>

        {/* ── Row 1: RPS + Latency time series ─────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="card p-5"
          >
            <SectionHeader title="Requests per Second" sub="Live SSE stream — updates on every metrics tick" />
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={ts}>
                <defs>
                  <linearGradient id="rpsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={EMERALD} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={EMERALD} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="t" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} />
                <Tooltip {...CHART_TOOLTIP} />
                <Area type="monotone" dataKey="rps" stroke={EMERALD} fill="url(#rpsGrad)" strokeWidth={1.5} dot={false} name="RPS" />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="card p-5"
          >
            <SectionHeader title="P95 Latency Over Time" sub="Max across all instances (ms)" />
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={ts}>
                <defs>
                  <linearGradient id="latGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={BLUE} stopOpacity={0.2} />
                    <stop offset="95%" stopColor={BLUE} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="t" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} unit="ms" />
                <Tooltip {...CHART_TOOLTIP} />
                <Area type="monotone" dataKey="latency" stroke={BLUE} fill="url(#latGrad)" strokeWidth={1.5} dot={false} name="P95 ms" />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>
        </div>

        {/* ── Row 2: Error rate + Cache bars ────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="card p-5"
          >
            <SectionHeader title="Error Rate — Per Instance" sub="Percentage of 5xx responses" />
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={errorBars} barSize={28}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="id" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} unit="%" />
                <Tooltip {...CHART_TOOLTIP} />
                <Bar dataKey="rate" name="Error %" radius={[4, 4, 0, 0]}>
                  {errorBars.map((entry, i) => (
                    <Cell key={i} fill={entry.rate > 5 ? RED : entry.rate > 1 ? AMBER : EMERALD} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="card p-5"
          >
            <SectionHeader title="Cache Hit Rate — Per Instance" sub="Percentage of responses served from Redis cache" />
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={cacheBars} barSize={28}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="id" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} unit="%" domain={[0, 100]} />
                <Tooltip {...CHART_TOOLTIP} />
                <Bar dataKey="hit" name="Cache Hit %" fill={PURPLE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </motion.div>
        </div>

        {/* ── Row 3: Latency percentile grouped bar + error time series ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="card p-5"
          >
            <SectionHeader title="Latency Percentiles — Per Instance" sub="P50 / P95 / P99 in milliseconds" />
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={latencyBars} barCategoryGap="25%">
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="id" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} unit="ms" />
                <Tooltip {...CHART_TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: "9px", fontFamily: "monospace", color: "#71717a" }} />
                <Bar dataKey="p50" name="P50" fill={EMERALD} radius={[3, 3, 0, 0]} barSize={10} />
                <Bar dataKey="p95" name="P95" fill={BLUE} radius={[3, 3, 0, 0]} barSize={10} />
                <Bar dataKey="p99" name="P99" fill={PURPLE} radius={[3, 3, 0, 0]} barSize={10} />
              </BarChart>
            </ResponsiveContainer>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="card p-5"
          >
            <SectionHeader title="Error Rate Over Time" sub="Avg across all instances (%)" />
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={ts}>
                <defs>
                  <linearGradient id="errGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={RED} stopOpacity={0.2} />
                    <stop offset="95%" stopColor={RED} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis dataKey="t" tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9, fill: "#52525b", fontFamily: "monospace" }} unit="%" />
                <Tooltip {...CHART_TOOLTIP} />
                <Area type="monotone" dataKey="errorPct" stroke={RED} fill="url(#errGrad)" strokeWidth={1.5} dot={false} name="Error %" />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>
        </div>

        {/* ── Row 4: Donut charts + circuit log ─────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Traffic distribution donut */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="card p-5"
          >
            <SectionHeader title="Traffic by Service" sub="RPS share" />
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={serviceSlices}
                  dataKey="rps"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={3}
                  strokeWidth={0}
                >
                  {serviceSlices.map((_, i) => (
                    <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip {...CHART_TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: "9px", fontFamily: "monospace", color: "#71717a" }} />
              </PieChart>
            </ResponsiveContainer>
          </motion.div>

          {/* Method distribution donut */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="card p-5"
          >
            <SectionHeader title="Request Methods" sub="From live request feed" />
            {methodSlices.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-[10px] font-mono text-zinc-700">
                Waiting for requests...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={methodSlices}
                    dataKey="count"
                    nameKey="method"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {methodSlices.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip {...CHART_TOOLTIP} />
                  <Legend wrapperStyle={{ fontSize: "9px", fontFamily: "monospace", color: "#71717a" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </motion.div>

          {/* Circuit breaker event log */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
            className="card p-5 flex flex-col"
          >
            <SectionHeader title="Circuit Breaker Log" sub="State transition audit trail" />
            <div className="flex-1 overflow-y-auto space-y-1" style={{ maxHeight: "200px" }}>
              {circuitLog.length === 0 ? (
                <div className="flex items-center justify-center h-16 text-[10px] font-mono text-zinc-700">
                  No transitions yet — inject chaos to trigger
                </div>
              ) : (
                circuitLog.map((ev, i) => (
                  <div key={i} className="flex items-center gap-2 text-[9px] font-mono py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-600 flex-shrink-0">{fmt(ev.ts)}</span>
                    <span className="text-zinc-400 truncate flex-1">{ev.instance}</span>
                    <span className={STATE_COLOR[ev.from] ?? "text-zinc-400"}>{ev.from}</span>
                    <span className="text-zinc-700">→</span>
                    <span className={STATE_COLOR[ev.to] ?? "text-zinc-400"}>{ev.to}</span>
                  </div>
                ))
              )}
            </div>
            <div className="mt-3 flex items-center gap-3 text-[9px] font-mono">
              <span className="flex items-center gap-1 text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> CLOSED</span>
              <span className="flex items-center gap-1 text-red-400"><span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block" /> OPEN</span>
              <span className="flex items-center gap-1 text-amber-400"><span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block" /> HALF_OPEN</span>
            </div>
          </motion.div>
        </div>

        {/* ── Row 5: Instance health table ──────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="card overflow-hidden"
        >
          <div className="px-5 py-3 border-b border-zinc-800">
            <h2 className="text-xs font-semibold text-zinc-300">Instance Health Table</h2>
            <p className="text-[9px] font-mono text-zinc-600 mt-0.5">Snapshot of all instances — updates every 5s</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[10px] font-mono">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-600 uppercase text-[9px] tracking-widest">
                  <th className="px-4 py-2.5 text-left">Instance</th>
                  <th className="px-4 py-2.5 text-left">Service</th>
                  <th className="px-4 py-2.5 text-right">Weight</th>
                  <th className="px-4 py-2.5 text-right">RPS</th>
                  <th className="px-4 py-2.5 text-right">P50</th>
                  <th className="px-4 py-2.5 text-right">P95</th>
                  <th className="px-4 py-2.5 text-right">P99</th>
                  <th className="px-4 py-2.5 text-right">Error%</th>
                  <th className="px-4 py-2.5 text-right">Cache%</th>
                  <th className="px-4 py-2.5 text-right">Circuit</th>
                  <th className="px-4 py-2.5 text-right">Health</th>
                </tr>
              </thead>
              <tbody>
                {metrics
                  ? Object.entries(metrics.services).flatMap(([svcName, svc]) =>
                      (svc.instances ?? []).map((inst) => (
                        <tr key={inst.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/40 transition-colors">
                          <td className="px-4 py-2 text-zinc-300">{inst.id}</td>
                          <td className="px-4 py-2 text-zinc-500">{svcName}</td>
                          <td className="px-4 py-2 text-right text-emerald-400">{inst.weight}%</td>
                          <td className="px-4 py-2 text-right text-zinc-400">{inst.rps.toFixed(0)}</td>
                          <td className="px-4 py-2 text-right text-zinc-400">{inst.latency_p50}ms</td>
                          <td className="px-4 py-2 text-right text-blue-400">{inst.latency_p95}ms</td>
                          <td className="px-4 py-2 text-right text-purple-400">{inst.latency_p99}ms</td>
                          <td className={`px-4 py-2 text-right ${inst.error_rate > 0.05 ? "text-red-400" : inst.error_rate > 0.01 ? "text-amber-400" : "text-emerald-400"}`}>
                            {(inst.error_rate * 100).toFixed(2)}%
                          </td>
                          <td className="px-4 py-2 text-right text-purple-400">
                            {(inst.cache_hit_rate * 100).toFixed(0)}%
                          </td>
                          <td className={`px-4 py-2 text-right ${STATE_COLOR[inst.circuit_state] ?? "text-zinc-400"}`}>
                            {inst.circuit_state}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <span className={`px-1.5 py-0.5 rounded text-[8px] ${inst.healthy ? "bg-emerald-900/30 text-emerald-400 border border-emerald-900/50" : "bg-red-900/30 text-red-400 border border-red-900/50"}`}>
                              {inst.healthy ? "UP" : "DOWN"}
                            </span>
                          </td>
                        </tr>
                      ))
                    )
                  : null}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
