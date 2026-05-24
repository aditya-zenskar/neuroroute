"use client";

import { motion } from "framer-motion";
import type { InstanceMetrics } from "../types";

interface Props {
  serviceName: string;
  instances: InstanceMetrics[];
}

export default function ServiceCard({ serviceName, instances }: Props) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <div className="w-1 h-3 rounded-full bg-emerald-500/60" />
        <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
          {serviceName}
        </span>
      </div>
      {(instances ?? []).map((inst) => (
        <InstanceCard key={inst.id} inst={inst} />
      ))}
    </div>
  );
}

function InstanceCard({ inst }: { inst: InstanceMetrics }) {
  const stateColor = {
    CLOSED: { ring: "#34d399", glow: "rgba(52,211,153,0.3)", text: "text-emerald-400" },
    OPEN: { ring: "#f87171", glow: "rgba(248,113,113,0.4)", text: "text-red-400" },
    HALF_OPEN: { ring: "#fbbf24", glow: "rgba(251,191,36,0.3)", text: "text-amber-400" },
  }[inst.circuit_state] ?? { ring: "#34d399", glow: "rgba(52,211,153,0.3)", text: "text-emerald-400" };

  const isOpen = inst.circuit_state === "OPEN";
  const isHalf = inst.circuit_state === "HALF_OPEN";

  // SVG ring
  const r = 18;
  const circ = 2 * Math.PI * r;
  const fillRatio = isOpen ? 0.55 : isHalf ? 0.75 : 1;
  const strokeDash = circ * fillRatio;
  const strokeGap = circ - strokeDash;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`card p-3 ${isOpen ? "red-glow border-red-900/50" : isHalf ? "amber-glow border-amber-900/50" : ""}`}
    >
      <div className="flex items-start gap-3">
        {/* Circuit Breaker Ring */}
        <div className="relative flex-shrink-0">
          <svg width="44" height="44" className="-rotate-90">
            {/* Track */}
            <circle
              cx="22" cy="22" r={r}
              fill="none"
              stroke="#27272a"
              strokeWidth="3"
            />
            {/* Fill */}
            <motion.circle
              cx="22" cy="22" r={r}
              fill="none"
              stroke={stateColor.ring}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${strokeDash} ${strokeGap}`}
              style={{ filter: `drop-shadow(0 0 4px ${stateColor.glow})` }}
              initial={{ strokeDasharray: "0 100" }}
              animate={{ strokeDasharray: `${strokeDash} ${strokeGap}` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <div
              className={`w-2 h-2 rounded-full ${
                inst.healthy && !isOpen ? "bg-emerald-400" : isOpen ? "bg-red-400 animate-pulse" : "bg-amber-400"
              }`}
            />
          </div>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-mono text-zinc-200 truncate">{inst.id}</span>
            <span className={`text-[9px] font-mono font-bold tracking-wider ${stateColor.text}`}>
              {inst.circuit_state === "HALF_OPEN" ? "HALF-OPEN" : inst.circuit_state}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 text-center">
            <MetricMini label="RPS" value={inst.rps.toFixed(0)} />
            <MetricMini
              label="P95"
              value={`${inst.latency_p95.toFixed(0)}ms`}
              color={inst.latency_p95 > 200 ? "amber" : inst.latency_p95 > 400 ? "red" : "normal"}
            />
            <MetricMini
              label="ERR"
              value={`${(inst.error_rate * 100).toFixed(1)}%`}
              color={inst.error_rate > 0.05 ? "red" : inst.error_rate > 0.02 ? "amber" : "normal"}
            />
          </div>

          <div className="mt-2 flex items-center justify-between">
            {/* Weight bar */}
            <div className="flex-1 mr-2">
              <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-emerald-500 rounded-full"
                  animate={{ width: `${inst.weight}%` }}
                  transition={{ duration: 0.5, ease: "easeOut" }}
                />
              </div>
            </div>
            <span className="text-[9px] font-mono text-zinc-500">{inst.weight}%</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function MetricMini({
  label,
  value,
  color = "normal",
}: {
  label: string;
  value: string;
  color?: "normal" | "amber" | "red";
}) {
  const colorMap = { normal: "text-zinc-300", amber: "text-amber-400", red: "text-red-400" };
  return (
    <div className="bg-zinc-800/50 rounded px-1 py-0.5">
      <div className="text-[8px] font-mono text-zinc-500 uppercase">{label}</div>
      <div className={`text-[10px] font-mono font-bold ${colorMap[color]}`}>{value}</div>
    </div>
  );
}
