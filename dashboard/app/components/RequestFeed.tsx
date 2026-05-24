"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { RequestEvent } from "../types";

interface Props {
  requests: RequestEvent[];
}

function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return `${diff}s`;
  return `${Math.floor(diff / 60)}m`;
}

const METHOD_COLOR: Record<string, string> = {
  GET: "bg-blue-500/20 text-blue-400 border-blue-800/50",
  POST: "bg-emerald-500/20 text-emerald-400 border-emerald-800/50",
  PUT: "bg-amber-500/20 text-amber-400 border-amber-800/50",
  DELETE: "bg-red-500/20 text-red-400 border-red-800/50",
  PATCH: "bg-purple-500/20 text-purple-400 border-purple-800/50",
};

function statusColor(code: number): string {
  if (code < 300) return "text-emerald-400";
  if (code < 400) return "text-blue-400";
  if (code < 500) return "text-amber-400";
  return "text-red-400";
}

function latencyColor(ms: number): string {
  if (ms < 100) return "text-emerald-400";
  if (ms < 500) return "text-amber-400";
  return "text-red-400";
}

export default function RequestFeed({ requests }: Props) {
  return (
    <div className="card flex flex-col" style={{ height: "100%", maxHeight: "340px" }}>
      <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between flex-shrink-0">
        <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
          Live Requests
        </span>
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-[9px] font-mono text-zinc-500">{requests.length} recent</span>
        </div>
      </div>
      {/* Fixed-height scroll container */}
      <div className="overflow-y-auto flex-1 min-h-0">
        <AnimatePresence initial={false}>
          {requests.length === 0 ? (
            <div className="flex items-center justify-center h-16 text-[10px] font-mono text-zinc-600">
              Waiting for requests...
            </div>
          ) : (
            requests.map((req) => (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors text-[10px]"
              >
                <span
                  className={`font-mono font-bold px-1.5 py-0.5 rounded border text-[9px] flex-shrink-0 ${
                    METHOD_COLOR[req.method] ?? "bg-zinc-800 text-zinc-400 border-zinc-700"
                  }`}
                >
                  {req.method}
                </span>
                <span className="font-mono text-zinc-300 truncate flex-1 min-w-0" title={req.path}>
                  {req.path.length > 28 ? req.path.slice(0, 28) + "…" : req.path}
                </span>
                <span className="font-mono text-zinc-500 hidden xl:block flex-shrink-0 text-[9px]">
                  {req.instance || req.service}
                </span>
                <span className={`font-mono font-bold flex-shrink-0 ${latencyColor(req.latency_ms)}`}>
                  {req.latency_ms}ms
                </span>
                <span className={`font-mono font-bold flex-shrink-0 ${statusColor(req.status)}`}>
                  {req.status}
                </span>
                <div className="flex gap-1 flex-shrink-0">
                  {req.cached && (
                    <span className="font-mono text-[8px] px-1 rounded bg-blue-900/30 text-blue-400 border border-blue-900/50">
                      CACHE
                    </span>
                  )}
                  {req.retried && (
                    <span className="font-mono text-[8px] px-1 rounded bg-amber-900/30 text-amber-400 border border-amber-900/50">
                      RETRY
                    </span>
                  )}
                </div>
                <span className="font-mono text-zinc-600 flex-shrink-0 text-[9px]">
                  {timeAgo(req.timestamp)}
                </span>
              </motion.div>
            ))
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
