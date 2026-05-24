"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Zap, ChevronDown, RotateCcw, Play, AlertTriangle, Clock } from "lucide-react";

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || "http://localhost:8080";

type ChaosType = "latency" | "error" | "down";

interface ActiveChaos {
  serviceId: string;
  type: ChaosType;
  value: number;
  expiresAt: number;
}

interface Scenario {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  steps: Array<{ serviceId: string; type: ChaosType; value: number; delay: number; duration: number }>;
}

const SERVICES = [
  { id: "user-1", label: "user-service-1" },
  { id: "user-2", label: "user-service-2" },
  { id: "payment-1", label: "payment-service" },
  { id: "auth-1", label: "auth-service" },
];

const SCENARIOS: Scenario[] = [
  {
    id: "cascade",
    name: "Cascade Failure",
    description: "Services fail one-by-one, tripping circuit breakers",
    color: "red",
    icon: "💥",
    steps: [
      { serviceId: "user-1", type: "error", value: 80, delay: 0, duration: 60 },
      { serviceId: "payment-1", type: "error", value: 80, delay: 3000, duration: 60 },
      { serviceId: "user-2", type: "error", value: 80, delay: 6000, duration: 60 },
    ],
  },
  {
    id: "network",
    name: "Network Partition",
    description: "One instance dies, survivor gets high latency",
    color: "amber",
    icon: "🔌",
    steps: [
      { serviceId: "user-2", type: "down", value: 0, delay: 0, duration: 45 },
      { serviceId: "user-1", type: "latency", value: 600, delay: 500, duration: 45 },
    ],
  },
  {
    id: "memory",
    name: "Memory Pressure",
    description: "All services slow down — watch AI re-weight",
    color: "amber",
    icon: "🐌",
    steps: [
      { serviceId: "user-1", type: "latency", value: 400, delay: 0, duration: 60 },
      { serviceId: "user-2", type: "latency", value: 150, delay: 0, duration: 60 },
      { serviceId: "payment-1", type: "latency", value: 700, delay: 1000, duration: 60 },
    ],
  },
  {
    id: "rolling",
    name: "Rolling Restart",
    description: "Simulates a zero-downtime deployment rollout",
    color: "blue",
    icon: "🔄",
    steps: [
      { serviceId: "user-1", type: "down", value: 0, delay: 0, duration: 12 },
      { serviceId: "user-2", type: "down", value: 0, delay: 14000, duration: 12 },
      { serviceId: "auth-1", type: "down", value: 0, delay: 28000, duration: 12 },
    ],
  },
];

async function injectChaos(serviceId: string, type: string, value: number, duration: number) {
  try {
    await fetch(`${GATEWAY_URL}/gateway/chaos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service_id: serviceId, type, value, duration }),
    });
  } catch { /* gateway might be briefly unavailable */ }
}

async function clearAllChaos() {
  try {
    await fetch(`${GATEWAY_URL}/gateway/chaos`, { method: "DELETE" });
  } catch { /* silent */ }
}

const SCENARIO_COLORS: Record<string, string> = {
  red: "border-red-900/50 hover:border-red-700/70 text-red-400",
  amber: "border-amber-900/50 hover:border-amber-700/70 text-amber-400",
  blue: "border-blue-900/50 hover:border-blue-700/70 text-blue-400",
  emerald: "border-emerald-900/50 hover:border-emerald-700/70 text-emerald-400",
};

export default function ChaosEngine() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"manual" | "scenarios">("scenarios");
  const [activeChaos, setActiveChaos] = useState<ActiveChaos[]>([]);
  const [runningScenario, setRunningScenario] = useState<string | null>(null);
  const [manualStates, setManualStates] = useState<Record<string, { latency: number; errorRate: number; down: boolean }>>(
    Object.fromEntries(SERVICES.map((s) => [s.id, { latency: 0, errorRate: 0, down: false }]))
  );
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const anyActive = activeChaos.length > 0;

  // Countdown timer
  useEffect(() => {
    const t = setInterval(() => {
      setActiveChaos((prev) => prev.filter((c) => Date.now() < c.expiresAt));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  async function runScenario(scenario: Scenario) {
    if (runningScenario) return;
    setRunningScenario(scenario.id);
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];

    const newChaos: ActiveChaos[] = [];
    for (const step of scenario.steps) {
      const t = setTimeout(async () => {
        await injectChaos(step.serviceId, step.type, step.value, step.duration);
        setActiveChaos((prev) => [
          ...prev.filter((c) => c.serviceId !== step.serviceId),
          { serviceId: step.serviceId, type: step.type, value: step.value, expiresAt: Date.now() + step.duration * 1000 },
        ]);
      }, step.delay);
      timersRef.current.push(t);
      newChaos.push({ serviceId: step.serviceId, type: step.type, value: step.value, expiresAt: Date.now() + step.delay + step.duration * 1000 });
    }

    const maxDuration = Math.max(...scenario.steps.map((s) => s.delay + s.duration * 1000));
    setTimeout(() => setRunningScenario(null), maxDuration + 1000);
  }

  async function handleClear() {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    await clearAllChaos();
    setActiveChaos([]);
    setRunningScenario(null);
    setManualStates(Object.fromEntries(SERVICES.map((s) => [s.id, { latency: 0, errorRate: 0, down: false }])));
  }

  async function handleManualLatency(svcId: string, ms: number) {
    setManualStates((p) => ({ ...p, [svcId]: { ...p[svcId], latency: ms } }));
    if (ms > 0) {
      await injectChaos(svcId, "latency", ms, 120);
      setActiveChaos((prev) => [...prev.filter((c) => c.serviceId !== svcId), { serviceId: svcId, type: "latency", value: ms, expiresAt: Date.now() + 120000 }]);
    }
  }

  async function handleManualError(svcId: string, pct: number) {
    setManualStates((p) => ({ ...p, [svcId]: { ...p[svcId], errorRate: pct } }));
    if (pct > 0) {
      await injectChaos(svcId, "error", pct, 120);
      setActiveChaos((prev) => [...prev.filter((c) => c.serviceId !== svcId), { serviceId: svcId, type: "error", value: pct, expiresAt: Date.now() + 120000 }]);
    }
  }

  async function handleManualDown(svcId: string) {
    const isDown = manualStates[svcId].down;
    setManualStates((p) => ({ ...p, [svcId]: { ...p[svcId], down: !isDown } }));
    if (!isDown) {
      await injectChaos(svcId, "down", 0, 120);
      setActiveChaos((prev) => [...prev.filter((c) => c.serviceId !== svcId), { serviceId: svcId, type: "down", value: 0, expiresAt: Date.now() + 120000 }]);
    } else {
      await handleClear();
    }
  }

  return (
    <div className="border-t border-zinc-800 bg-zinc-950/80">
      {/* Header */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full px-6 py-2.5 flex items-center justify-between hover:bg-zinc-900/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Zap className={`w-4 h-4 ${anyActive ? "text-red-400 animate-pulse" : "text-amber-400"}`} />
          <span className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-widest">
            Chaos Engine
          </span>
          {runningScenario && (
            <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-red-950/60 border border-red-800/50 text-red-300 animate-pulse">
              SCENARIO ACTIVE
            </span>
          )}
          {activeChaos.length > 0 && !runningScenario && (
            <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-800/50 text-amber-300">
              {activeChaos.length} INJECTED
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {anyActive && (
            <button
              onClick={(e) => { e.stopPropagation(); handleClear(); }}
              className="flex items-center gap-1 text-[10px] font-mono text-zinc-400 hover:text-emerald-400 transition-colors"
            >
              <RotateCcw className="w-3 h-3" /> Heal All
            </button>
          )}
          <ChevronDown className={`w-4 h-4 text-zinc-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </div>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-4">
              {/* Active chaos indicators */}
              {activeChaos.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {activeChaos.map((c) => {
                    const remaining = Math.max(0, Math.ceil((c.expiresAt - Date.now()) / 1000));
                    return (
                      <div key={c.serviceId} className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-red-950/30 border border-red-900/40 text-[9px] font-mono">
                        <div className="w-1 h-1 rounded-full bg-red-400 animate-pulse" />
                        <span className="text-red-300">{c.serviceId}</span>
                        <span className="text-zinc-500">{c.type}</span>
                        <Clock className="w-2.5 h-2.5 text-zinc-600" />
                        <span className="text-zinc-500">{remaining}s</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tabs */}
              <div className="flex gap-1 mb-3">
                {(["scenarios", "manual"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className={`px-3 py-1 rounded text-[10px] font-mono uppercase tracking-wider transition-colors ${
                      tab === t ? "bg-zinc-800 text-zinc-200" : "text-zinc-600 hover:text-zinc-400"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {tab === "scenarios" && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {SCENARIOS.map((scenario) => {
                    const isRunning = runningScenario === scenario.id;
                    const colorClass = SCENARIO_COLORS[scenario.color] ?? SCENARIO_COLORS.amber;
                    return (
                      <button
                        key={scenario.id}
                        onClick={() => runScenario(scenario)}
                        disabled={!!runningScenario}
                        className={`card p-3 text-left transition-all hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed ${colorClass} ${isRunning ? "animate-pulse" : ""}`}
                      >
                        <div className="text-xl mb-1.5">{scenario.icon}</div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs font-mono font-bold text-zinc-200">{scenario.name}</span>
                          {isRunning && <Play className="w-3 h-3 text-red-400 animate-pulse" />}
                        </div>
                        <p className="text-[9px] font-mono text-zinc-500 leading-relaxed">{scenario.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {scenario.steps.map((s, i) => (
                            <span key={i} className="text-[8px] font-mono px-1 py-0.5 rounded bg-zinc-800/80 text-zinc-500">
                              {s.serviceId}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === "manual" && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {SERVICES.map((svc) => {
                    const state = manualStates[svc.id];
                    const isActive = activeChaos.some((c) => c.serviceId === svc.id);
                    return (
                      <div key={svc.id} className={`card p-3 ${isActive ? "border-red-900/50" : ""}`}>
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[10px] font-mono text-zinc-300">{svc.label}</span>
                          {isActive && <div className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />}
                        </div>
                        <div className="space-y-2.5">
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className="text-[9px] font-mono text-zinc-500">Latency</span>
                              <span className="text-[9px] font-mono text-amber-400">{state.latency}ms</span>
                            </div>
                            <input type="range" min={0} max={2000} step={50} value={state.latency}
                              onChange={(e) => handleManualLatency(svc.id, Number(e.target.value))}
                              className="w-full h-1 accent-amber-400 cursor-pointer" />
                          </div>
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className="text-[9px] font-mono text-zinc-500">Error Rate</span>
                              <span className="text-[9px] font-mono text-red-400">{state.errorRate}%</span>
                            </div>
                            <input type="range" min={0} max={100} step={5} value={state.errorRate}
                              onChange={(e) => handleManualError(svc.id, Number(e.target.value))}
                              className="w-full h-1 accent-red-400 cursor-pointer" />
                          </div>
                          <button
                            onClick={() => handleManualDown(svc.id)}
                            className={`w-full py-1.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider border transition-colors ${
                              state.down ? "bg-red-950/50 border-red-700 text-red-300" : "border-zinc-700 text-zinc-500 hover:border-zinc-500 hover:text-zinc-300"
                            }`}
                          >
                            {state.down ? "⚠ KILLED" : "Kill Service"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Scenario descriptions */}
              {tab === "scenarios" && (
                <div className="mt-3 p-3 rounded-md bg-zinc-900/50 border border-zinc-800">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="text-[10px] font-mono text-zinc-500 leading-relaxed">
                      <strong className="text-zinc-400">Demo tip:</strong> Run "Cascade Failure" with Load Simulator at 200+ RPS to see circuit breakers trip in sequence.
                      Watch the AI Insights panel — Gemini will explain each routing adjustment.
                      Click "Heal All" after ~30s to watch automatic recovery.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
