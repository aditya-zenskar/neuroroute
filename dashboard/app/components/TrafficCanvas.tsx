"use client";

import { useEffect, useRef } from "react";
import type { MetricsSnapshot } from "../types";

// ── Types ────────────────────────────────────────────────────────────────────
interface Particle {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  progress: number;
  speed: number;
  color: string;
  radius: number;
  alpha: number;
  reverse: boolean; // true = response packet (service → gateway)
  isError: boolean;
}

interface PulseRing {
  radius: number;
  alpha: number;
  speed: number;
}

interface ServiceNode {
  id: string;
  x: number;
  y: number;
  color: string;
  glowColor: string;
  circuitState: "CLOSED" | "OPEN" | "HALF_OPEN";
  weight: number;
  rps: number;
  latencyP95: number;
  errorRate: number;
  healthy: boolean;
}

// ── Colors ───────────────────────────────────────────────────────────────────
const C = {
  emerald: "#34d399",
  emeraldDim: "#059669",
  red: "#f87171",
  redDim: "#dc2626",
  amber: "#fbbf24",
  amberDim: "#d97706",
  blue: "#60a5fa",
  purple: "#a78bfa",
  zinc700: "#3f3f46",
  zinc800: "#27272a",
  zinc900: "#18181b",
  zinc300: "#d4d4d8",
  zinc500: "#71717a",
  zinc600: "#52525b",
};

function hexAlpha(hex: string, a: number) {
  const n = Math.round(a * 255)
    .toString(16)
    .padStart(2, "0");
  return hex + n;
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

// ── Draw helpers ─────────────────────────────────────────────────────────────
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawGatewayNode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  totalRPS: number,
  pulseRings: PulseRing[]
) {
  const R = 30;

  // Pulse rings
  for (const ring of pulseRings) {
    ctx.beginPath();
    ctx.arc(x, y, ring.radius, 0, Math.PI * 2);
    ctx.strokeStyle = hexAlpha(C.emerald, ring.alpha * 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Outer glow
  ctx.shadowColor = C.emerald;
  ctx.shadowBlur = 24;

  // Hexagon outline (draw as circle for speed)
  ctx.beginPath();
  ctx.arc(x, y, R + 4, 0, Math.PI * 2);
  ctx.strokeStyle = hexAlpha(C.emerald, 0.25);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Main circle
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fillStyle = hexAlpha(C.emeraldDim, 0.12);
  ctx.fill();
  ctx.strokeStyle = hexAlpha(C.emerald, 0.7);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Inner labels
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = C.emerald;
  ctx.font = "bold 9px ui-monospace, monospace";
  ctx.fillText("GATEWAY", x, y - 7);

  ctx.fillStyle = C.emerald;
  ctx.font = "bold 12px ui-monospace, monospace";
  ctx.fillText(Math.round(totalRPS).toString(), x, y + 6);

  ctx.fillStyle = C.zinc600;
  ctx.font = "7px ui-monospace, monospace";
  ctx.fillText("req/s", x, y + 17);
}

function drawServiceNode(
  ctx: CanvasRenderingContext2D,
  node: ServiceNode
) {
  const W = 96;
  const H = 56;
  const x = node.x - W / 2;
  const y = node.y - H / 2;

  const isOpen = node.circuitState === "OPEN";
  const isHalf = node.circuitState === "HALF_OPEN";
  const borderColor = isOpen ? C.red : isHalf ? C.amber : node.errorRate > 0.05 ? C.amber : C.emerald;
  const glowColor = isOpen ? C.red : isHalf ? C.amber : C.emerald;

  // Glow
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = isOpen ? 18 : 8;

  // Background
  roundRect(ctx, x, y, W, H, 6);
  ctx.fillStyle = isOpen
    ? hexAlpha(C.redDim, 0.08)
    : hexAlpha(C.zinc900, 0.92);
  ctx.fill();

  // Border
  roundRect(ctx, x, y, W, H, 6);
  ctx.strokeStyle = hexAlpha(borderColor, isOpen ? 0.6 : 0.35);
  ctx.lineWidth = isOpen ? 1.5 : 1;
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Circuit state badge (top-right)
  const badgeColor = isOpen ? C.red : isHalf ? C.amber : C.emerald;
  ctx.beginPath();
  ctx.arc(x + W - 8, y + 8, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = hexAlpha(badgeColor, isOpen ? 1 : 0.5);
  ctx.fill();

  // Weight badge (top-left)
  ctx.fillStyle = C.zinc700;
  ctx.font = "bold 7px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = C.zinc500;
  ctx.fillText(`${node.weight}%`, x + 5, y + 4);

  // Instance name
  ctx.fillStyle = isOpen ? C.red : C.zinc300;
  ctx.font = `bold 9px ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(node.id.toUpperCase(), node.x, node.y - 9);

  // Stats line 1: RPS
  ctx.fillStyle = C.emerald;
  ctx.font = "bold 10px ui-monospace, monospace";
  ctx.fillText(Math.round(node.rps).toString(), node.x - 16, node.y + 5);
  ctx.fillStyle = C.zinc600;
  ctx.font = "7px ui-monospace, monospace";
  ctx.fillText("rps", node.x - 16, node.y + 16);

  // Stats line 2: latency
  const latColor = node.latencyP95 < 100 ? C.emerald : node.latencyP95 < 300 ? C.amber : C.red;
  ctx.fillStyle = latColor;
  ctx.font = "bold 10px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${node.latencyP95}`, node.x + 16, node.y + 5);
  ctx.fillStyle = C.zinc600;
  ctx.font = "7px ui-monospace, monospace";
  ctx.fillText("ms", node.x + 16, node.y + 16);

  // Error state overlay
  if (isOpen) {
    ctx.fillStyle = hexAlpha(C.red, 0.85);
    ctx.font = "bold 8px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("⚡ CIRCUIT OPEN", node.x, node.y + 24);
  } else if (isHalf) {
    ctx.fillStyle = hexAlpha(C.amber, 0.85);
    ctx.font = "8px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("◑ PROBING", node.x, node.y + 24);
  }
}

function drawConnection(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  node: ServiceNode
) {
  const isOpen = node.circuitState === "OPEN";
  const isHalf = node.circuitState === "HALF_OPEN";

  const cp1x = gx + (node.x - gx) * 0.5;
  const cp1y = gy;
  const cp2x = gx + (node.x - gx) * 0.5;
  const cp2y = node.y;

  // Weight-based line thickness (1–3.5px)
  const thickness = Math.max(1, Math.min(3.5, (node.weight / 100) * 3.5));

  if (isOpen) {
    // Broken / dashed red line for open circuit
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, node.x, node.y);
    ctx.strokeStyle = hexAlpha(C.red, 0.25);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }

  const lineColor = isHalf
    ? hexAlpha(C.amber, 0.15)
    : node.errorRate > 0.08
    ? hexAlpha(C.amber, 0.12)
    : hexAlpha(C.emerald, 0.1);

  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, node.x, node.y);
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = thickness;
  ctx.stroke();
}

// ── Main component ────────────────────────────────────────────────────────────
export default function TrafficCanvas({ metrics }: { metrics: MetricsSnapshot | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const metricsRef = useRef<MetricsSnapshot | null>(metrics);
  const particlesRef = useRef<Particle[]>([]);
  const pulseRingsRef = useRef<PulseRing[]>([]);
  const lastEmitRef = useRef<Record<string, number>>({});
  const lastPulseRef = useRef(0);
  const animRef = useRef(0);

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;

    function resize() {
      canvas!.width = canvas!.offsetWidth * devicePixelRatio;
      canvas!.height = canvas!.offsetHeight * devicePixelRatio;
      ctx.scale(devicePixelRatio, devicePixelRatio);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function getLayout(w: number, h: number): { gx: number; gy: number; nodes: ServiceNode[] } {
      const snap = metricsRef.current;
      const gx = w * 0.22;
      const gy = h * 0.5;
      const svcX = w * 0.72;

      const instances = snap
        ? Object.entries(snap.services).flatMap(([, svc]) => svc.instances ?? [])
        : [
            { id: "user-1", circuit_state: "CLOSED" as const, weight: 50, rps: 300, latency_p95: 95, error_rate: 0.008, healthy: true },
            { id: "user-2", circuit_state: "CLOSED" as const, weight: 50, rps: 280, latency_p95: 105, error_rate: 0.012, healthy: true },
            { id: "payment-1", circuit_state: "CLOSED" as const, weight: 100, rps: 148, latency_p95: 145, error_rate: 0.003, healthy: true },
            { id: "auth-1", circuit_state: "CLOSED" as const, weight: 100, rps: 89, latency_p95: 38, error_rate: 0.001, healthy: true },
          ];

      const n = instances.length;
      const spacing = Math.min(h * 0.22, (h * 0.82) / n);
      const startY = h / 2 - ((n - 1) * spacing) / 2;

      const nodes: ServiceNode[] = instances.map((inst, i) => {
        const isOpen = inst.circuit_state === "OPEN";
        const isHalf = inst.circuit_state === "HALF_OPEN";
        const color = isOpen ? C.red : isHalf ? C.amber : C.emerald;
        return {
          id: inst.id,
          x: svcX,
          y: startY + i * spacing,
          color,
          glowColor: color,
          circuitState: inst.circuit_state,
          weight: inst.weight,
          rps: inst.rps,
          latencyP95: inst.latency_p95,
          errorRate: inst.error_rate,
          healthy: inst.healthy,
        };
      });

      return { gx, gy, nodes };
    }

    function emitParticle(gx: number, gy: number, node: ServiceNode) {
      if (node.circuitState === "OPEN") return;

      const isErr = Math.random() < node.errorRate * 8;
      const isCached = !isErr && Math.random() < 0.12;
      const isSlow = !isErr && node.latencyP95 > 200;

      const color = isErr ? C.red : isCached ? C.amber : isSlow ? C.blue : C.emerald;
      const radius = isErr ? 3 : isCached ? 2 : 2.5;
      const speed = isSlow ? 0.004 : 0.009 + Math.random() * 0.006;

      const jitter = (Math.random() - 0.5) * 10;
      const cp1x = gx + (node.x - gx) * 0.45;
      const cp1y = gy + jitter;
      const cp2x = gx + (node.x - gx) * 0.55;
      const cp2y = node.y + jitter;

      particlesRef.current.push({
        startX: gx, startY: gy,
        targetX: node.x, targetY: node.y,
        cp1x, cp1y, cp2x, cp2y,
        progress: 0,
        speed,
        color,
        radius,
        alpha: 0,
        reverse: false,
        isError: isErr,
      });

      // Response packet (flows back)
      if (!isErr && Math.random() < 0.45) {
        const respColor = isCached ? C.amber : C.emeraldDim;
        particlesRef.current.push({
          startX: node.x, startY: node.y,
          targetX: gx, targetY: gy,
          cp1x: cp2x, cp1y: cp2y,
          cp2x: cp1x, cp2y: cp1y,
          progress: 0,
          speed: speed * 1.1,
          color: respColor,
          radius: radius * 0.75,
          alpha: 0,
          reverse: true,
          isError: false,
        });
      }
    }

    let lastTime = 0;

    function frame(now: number) {
      const dt = now - lastTime;
      lastTime = now;

      const w = canvas!.offsetWidth;
      const h = canvas!.offsetHeight;
      ctx.clearRect(0, 0, w, h);

      const { gx, gy, nodes } = getLayout(w, h);
      const snap = metricsRef.current;
      const totalRPS = snap?.total_rps ?? 847;

      // ── Pulse rings ───────────────────────────────────────
      const pulseInterval = Math.max(300, 2000 / (totalRPS / 200));
      if (now - lastPulseRef.current > pulseInterval) {
        pulseRingsRef.current.push({ radius: 32, alpha: 0.8, speed: 0.8 });
        lastPulseRef.current = now;
      }
      pulseRingsRef.current = pulseRingsRef.current.filter((r) => r.alpha > 0.01);
      for (const ring of pulseRingsRef.current) {
        ring.radius += (dt / 1000) * 40;
        ring.alpha *= 0.95;
      }

      // ── Connection lines ──────────────────────────────────
      for (const node of nodes) {
        drawConnection(ctx, gx, gy, node);
      }

      // ── Emit particles ────────────────────────────────────
      for (const node of nodes) {
        if (node.circuitState === "OPEN") continue;
        const rps = Math.max(1, node.rps);
        const emitMs = 1000 / Math.min(rps / 4, 12);
        const key = node.id;
        if (!lastEmitRef.current[key]) lastEmitRef.current[key] = 0;
        if (now - lastEmitRef.current[key] > emitMs) {
          emitParticle(gx, gy, node);
          lastEmitRef.current[key] = now;
        }
      }

      // Cap total particles
      if (particlesRef.current.length > 300) {
        particlesRef.current = particlesRef.current.slice(-220);
      }

      // ── Draw & update particles ───────────────────────────
      const alive: Particle[] = [];
      for (const p of particlesRef.current) {
        p.progress = Math.min(1, p.progress + p.speed);
        if (p.progress >= 1) continue;

        const t = easeInOut(p.progress);
        const mt = 1 - t;
        const px =
          mt * mt * mt * p.startX +
          3 * mt * mt * t * p.cp1x +
          3 * mt * t * t * p.cp2x +
          t * t * t * p.targetX;
        const py =
          mt * mt * mt * p.startY +
          3 * mt * mt * t * p.cp1y +
          3 * mt * t * t * p.cp2y +
          t * t * t * p.targetY;

        if (p.progress < 0.12) p.alpha = p.progress / 0.12;
        else if (p.progress > 0.82) p.alpha = (1 - p.progress) / 0.18;
        else p.alpha = 1;

        // Glow for error particles
        if (p.isError) {
          ctx.shadowColor = C.red;
          ctx.shadowBlur = 10;
        } else {
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 5;
        }

        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(p.color, p.alpha);
        ctx.fill();
        ctx.shadowBlur = 0;

        alive.push(p);
      }
      particlesRef.current = alive;

      // ── Service nodes ─────────────────────────────────────
      for (const node of nodes) {
        drawServiceNode(ctx, node);
      }

      // ── Gateway node (drawn last so it's on top) ──────────
      drawGatewayNode(ctx, gx, gy, totalRPS, pulseRingsRef.current);

      // ── Legend (bottom-left) ──────────────────────────────
      const legendItems = [
        { color: C.emerald, label: "request" },
        { color: C.amber, label: "cached" },
        { color: C.blue, label: "slow" },
        { color: C.red, label: "error" },
      ];
      let lx = 10;
      const ly = h - 12;
      ctx.font = "7px ui-monospace, monospace";
      ctx.textBaseline = "middle";
      for (const item of legendItems) {
        ctx.beginPath();
        ctx.arc(lx + 4, ly, 3, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(item.color, 0.75);
        ctx.fill();
        ctx.fillStyle = C.zinc600;
        ctx.textAlign = "left";
        ctx.fillText(item.label, lx + 10, ly);
        lx += 58;
      }

      animRef.current = requestAnimationFrame(frame);
    }

    animRef.current = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(animRef.current);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full"
      style={{ display: "block" }}
    />
  );
}
