"use client";

import CountUp from "react-countup";
import { Activity } from "lucide-react";
import type { MetricsSnapshot } from "../types";

interface Props {
  metrics: MetricsSnapshot | null;
  connected: boolean;
}

export default function TopBar({ metrics, connected }: Props) {
  const totalRPS = metrics?.total_rps ?? 0;
  const totalServed = metrics?.total_requests_served ?? 0;

  let servicesUp = 0;
  let totalInstances = 0;
  let totalP95Sum = 0;
  let p95Count = 0;

  if (metrics?.services) {
    for (const svc of Object.values(metrics.services)) {
      for (const inst of (svc.instances ?? [])) {
        totalInstances++;
        if (inst.healthy && inst.circuit_state !== "OPEN") servicesUp++;
        if (inst.latency_p95 > 0) {
          totalP95Sum += inst.latency_p95;
          p95Count++;
        }
      }
    }
  }

  const avgP95 = p95Count > 0 ? totalP95Sum / p95Count : 0;

  return (
    <header className="border-b border-zinc-800 bg-zinc-950/60">
      <div className="px-6 py-2.5 flex items-center justify-between">
        {/* Live Stats */}
        <div className="flex items-center gap-6">
          <StatChip
            label="Total RPS"
            value={totalRPS}
            unit="req/s"
            decimals={0}
            color="emerald"
          />
          <div className="w-px h-6 bg-zinc-800" />
          <StatChip
            label="Served"
            value={totalServed}
            unit=""
            decimals={0}
            color="zinc"
            compact
          />
          <div className="w-px h-6 bg-zinc-800" />
          <StatChip
            label="Instances Up"
            value={servicesUp}
            unit={`/ ${totalInstances}`}
            decimals={0}
            color={servicesUp === totalInstances ? "emerald" : "amber"}
          />
          <div className="w-px h-6 bg-zinc-800" />
          <StatChip
            label="Avg P95"
            value={avgP95}
            unit="ms"
            decimals={0}
            color={avgP95 < 100 ? "emerald" : avgP95 < 250 ? "amber" : "red"}
          />
        </div>

        {/* Connection Status */}
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-zinc-500" />
          <div className="flex items-center gap-1.5">
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                connected
                  ? "bg-emerald-400 status-pulse"
                  : "bg-red-400 animate-pulse"
              }`}
            />
            <span
              className={`text-xs font-mono ${
                connected ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {connected ? "LIVE" : "OFFLINE"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

function StatChip({
  label,
  value,
  unit,
  decimals,
  color,
  compact,
}: {
  label: string;
  value: number;
  unit: string;
  decimals: number;
  color: "emerald" | "amber" | "red" | "zinc";
  compact?: boolean;
}) {
  const colorMap = {
    emerald: "text-emerald-400",
    amber: "text-amber-400",
    red: "text-red-400",
    zinc: "text-zinc-300",
  };

  return (
    <div className="text-center">
      <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider mb-0.5">
        {label}
      </div>
      <div className={`text-sm font-mono font-bold ${colorMap[color]}`}>
        <CountUp
          end={value}
          duration={0.6}
          decimals={decimals}
          separator={compact ? "" : ","}
          preserveValue
        />
        {unit && (
          <span className="text-zinc-500 text-[10px] ml-1">{unit}</span>
        )}
      </div>
    </div>
  );
}
