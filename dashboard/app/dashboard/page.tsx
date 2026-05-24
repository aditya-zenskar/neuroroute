"use client";

import dynamic from "next/dynamic";
import { useGatewayStream } from "../hooks/useGatewayStream";
import TopBar from "../components/TopBar";
import ServiceCard from "../components/ServiceCard";
import AIInsightsPanel from "../components/AIInsightsPanel";
import MetricsCharts from "../components/MetricsCharts";
import RequestFeed from "../components/RequestFeed";
import ChaosEngine from "../components/ChaosEngine";
import LoadSimulator from "../components/LoadSimulator";

const TrafficCanvas = dynamic(() => import("../components/TrafficCanvas"), { ssr: false });

export default function Dashboard() {
  const { connected, metrics, requests, aiInsight, timeSeries } = useGatewayStream();

  const allInstances = metrics?.services
    ? Object.entries(metrics.services).map(([name, svc]) => ({
        name,
        instances: svc.instances ?? [],
      }))
    : [];

  return (
    <div className="flex flex-col min-h-screen bg-zinc-950 grid-bg">
      <TopBar metrics={metrics} connected={connected} />

      <main className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 grid grid-cols-[280px_1fr_280px] gap-3 p-3 min-h-0">
          {/* Left: Services */}
          <aside className="flex flex-col gap-3 overflow-y-auto min-h-0">
            <div className="text-[9px] font-mono text-zinc-600 uppercase tracking-widest px-1">
              Service Instances
            </div>
            {allInstances.map(({ name, instances }) => (
              <ServiceCard key={name} serviceName={name} instances={instances} />
            ))}
            <div className="mt-auto">
              <LoadSimulator />
            </div>
          </aside>

          {/* Center: Traffic + Requests */}
          <section className="flex flex-col gap-3 min-h-0">
            <div className="card flex-shrink-0 relative overflow-hidden" style={{ height: "240px" }}>
              <div className="absolute top-2 left-3 text-[9px] font-mono text-zinc-600 uppercase tracking-widest z-10">
                Traffic Flow
              </div>
              <TrafficCanvas metrics={metrics} />
            </div>
            <div className="flex-1 min-h-0">
              <RequestFeed requests={requests} />
            </div>
          </section>

          {/* Right: AI + Charts */}
          <aside className="flex flex-col gap-3 overflow-y-auto min-h-0">
            <div className="text-[9px] font-mono text-zinc-600 uppercase tracking-widest px-1">
              Intelligence
            </div>
            <div className="flex-1 min-h-0" style={{ minHeight: "280px" }}>
              <AIInsightsPanel insight={aiInsight} />
            </div>
            <div>
              <MetricsCharts timeSeries={timeSeries} />
            </div>
          </aside>
        </div>

        {/* Bottom: Chaos Engine */}
        <div className="flex-shrink-0">
          <ChaosEngine />
        </div>
      </main>
    </div>
  );
}
