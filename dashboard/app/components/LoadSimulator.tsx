"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Square, Gauge } from "lucide-react";

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || "http://localhost:8080";

const ENDPOINTS = [
  { method: "GET", path: "/users" },
  { method: "GET", path: "/users/1" },
  { method: "GET", path: "/users/2" },
  { method: "GET", path: "/users/3" },
  { method: "GET", path: "/payments/history" },
  { method: "POST", path: "/auth/token", body: { username: "demo", password: "demo" } },
];

export default function LoadSimulator() {
  const [running, setRunning] = useState(false);
  const [rps, setRps] = useState(50);
  const [sent, setSent] = useState(0);
  const [errors, setErrors] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sentRef = useRef(0);
  const errorsRef = useRef(0);

  function sendBatch() {
    const endpoint = ENDPOINTS[Math.floor(Math.random() * ENDPOINTS.length)];
    fetch(`${GATEWAY_URL}${endpoint.path}`, {
      method: endpoint.method,
      headers: endpoint.body ? { "Content-Type": "application/json" } : {},
      body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
    })
      .then((r) => {
        sentRef.current++;
        if (r.status >= 500) errorsRef.current++;
      })
      .catch(() => {
        sentRef.current++;
        errorsRef.current++;
      });
  }

  useEffect(() => {
    if (running) {
      const batchSize = Math.ceil(rps / 10);
      intervalRef.current = setInterval(() => {
        for (let i = 0; i < batchSize; i++) sendBatch();
        setSent(sentRef.current);
        setErrors(errorsRef.current);
      }, 100);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running, rps]);

  function toggle() {
    if (!running) {
      sentRef.current = 0;
      errorsRef.current = 0;
      setSent(0);
      setErrors(0);
    }
    setRunning((r) => !r);
  }

  return (
    <div className="card p-3">
      <div className="flex items-center gap-2 mb-3">
        <Gauge className="w-3.5 h-3.5 text-zinc-400" />
        <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
          Load Simulator
        </span>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <div className="flex-1">
          <div className="flex justify-between mb-1">
            <span className="text-[9px] font-mono text-zinc-500">Target RPS</span>
            <span className="text-[9px] font-mono text-emerald-400">{rps}</span>
          </div>
          <input
            type="range"
            min={10} max={500} step={10}
            value={rps}
            onChange={(e) => setRps(Number(e.target.value))}
            className="w-full h-1 accent-emerald-400 cursor-pointer"
          />
        </div>
        <button
          onClick={toggle}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[10px] font-mono font-bold border transition-colors ${
            running
              ? "bg-red-950/50 border-red-700 text-red-300 hover:border-red-600"
              : "bg-emerald-950/50 border-emerald-700 text-emerald-300 hover:border-emerald-500 emerald-glow"
          }`}
        >
          {running ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          {running ? "STOP" : "START"}
        </button>
      </div>

      {running && (
        <div className="flex gap-4">
          <div className="text-center">
            <div className="text-[8px] font-mono text-zinc-500">Sent</div>
            <div className="text-xs font-mono font-bold text-emerald-400">{sent.toLocaleString()}</div>
          </div>
          <div className="text-center">
            <div className="text-[8px] font-mono text-zinc-500">Errors</div>
            <div className={`text-xs font-mono font-bold ${errors > 0 ? "text-red-400" : "text-zinc-500"}`}>
              {errors}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[8px] font-mono text-zinc-500">Err%</div>
            <div className="text-xs font-mono font-bold text-zinc-400">
              {sent > 0 ? ((errors / sent) * 100).toFixed(1) : "0"}%
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
