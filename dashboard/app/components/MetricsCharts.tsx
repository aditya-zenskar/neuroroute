"use client";

import { AreaChart, Area, ResponsiveContainer, Tooltip } from "recharts";
import type { TimeSeriesPoint } from "../types";

interface Props {
  timeSeries: TimeSeriesPoint[];
}

function Sparkline({
  data,
  dataKey,
  color,
  label,
  unit,
  latest,
  latestColor,
}: {
  data: TimeSeriesPoint[];
  dataKey: keyof TimeSeriesPoint;
  color: string;
  label: string;
  unit: string;
  latest: string;
  latestColor: string;
}) {
  return (
    <div className="card p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest">{label}</span>
        <span className={`text-sm font-mono font-bold ${latestColor}`}>
          {latest}
          <span className="text-[9px] text-zinc-600 ml-0.5">{unit}</span>
        </span>
      </div>
      <div className="h-12">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`grad-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey={dataKey}
              stroke={color}
              strokeWidth={1.5}
              fill={`url(#grad-${dataKey})`}
              dot={false}
              isAnimationActive={false}
            />
            <Tooltip
              contentStyle={{
                background: "#18181b",
                border: "1px solid #27272a",
                borderRadius: 4,
                fontSize: 10,
                fontFamily: "monospace",
                padding: "4px 8px",
              }}
              itemStyle={{ color }}
              formatter={(v: number) => [`${v.toFixed(1)}${unit}`, label]}
              labelFormatter={() => ""}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function MetricsCharts({ timeSeries }: Props) {
  const last = timeSeries[timeSeries.length - 1];

  const rps = last?.rps ?? 0;
  const p95 = last?.latency_p95 ?? 0;
  const errRate = last?.error_rate ?? 0;

  const p95Color = p95 < 100 ? "#34d399" : p95 < 250 ? "#fbbf24" : "#f87171";
  const errColor = errRate < 0.02 ? "#34d399" : errRate < 0.05 ? "#fbbf24" : "#f87171";

  return (
    <div className="space-y-2">
      <Sparkline
        data={timeSeries}
        dataKey="rps"
        color="#34d399"
        label="Requests / sec"
        unit=""
        latest={rps.toFixed(0)}
        latestColor="text-emerald-400"
      />
      <Sparkline
        data={timeSeries}
        dataKey="latency_p95"
        color={p95Color}
        label="P95 Latency"
        unit="ms"
        latest={p95.toFixed(0)}
        latestColor={p95 < 100 ? "text-emerald-400" : p95 < 250 ? "text-amber-400" : "text-red-400"}
      />
      <Sparkline
        data={timeSeries}
        dataKey="error_rate"
        color={errColor}
        label="Error Rate"
        unit="%"
        latest={(errRate * 100).toFixed(2)}
        latestColor={errRate < 0.02 ? "text-emerald-400" : errRate < 0.05 ? "text-amber-400" : "text-red-400"}
      />
    </div>
  );
}
