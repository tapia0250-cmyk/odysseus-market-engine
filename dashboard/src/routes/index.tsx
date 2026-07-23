import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AnimatedContent } from "@/components/motion/AnimatedContent";
import { CountUp } from "@/components/motion/CountUp";
import { SpotlightCard } from "@/components/motion/SpotlightCard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Odysseus — Market Engine" },
      {
        name: "description",
        content:
          "Live C++ matching-engine simulation with order book, trade tape, and analytics for the ODYS synthetic market.",
      },
      { property: "og:title", content: "Odysseus — Market Engine" },
      {
        property: "og:description",
        content:
          "Live C++ matching-engine simulation with order book, trade tape, and analytics for the ODYS synthetic market.",
      },
    ],
  }),
  component: HelixDashboard,
});

type Level = { price: number; size: number };
type Trade = { id: number; price: number; quantity: number; side: "buy" | "sell"; ts: number };
type Snapshot = {
  bids: Level[];
  asks: Level[];
  trades: Trade[];
  bestBid: number;
  bestAsk: number;
  spread: number;
  mid: number;
  engineMetrics?: { ordersProcessed: number; tradesExecuted: number; avgMatchNs: number; p95MatchNs: number };
};

function gatewayOrigin() {
  return typeof window !== "undefined" && window.location.hostname === "localhost" && window.location.port === "4174"
    ? "http://localhost:4173"
    : "";
}

function useSimulation() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [history, setHistory] = useState<{ t: number; v: number }[]>([]);

  useEffect(() => {
    const localDevelopment = window.location.hostname === "localhost" && window.location.port === "4174";
    const socketOrigin = localDevelopment
      ? "ws://localhost:4173"
      : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
    const applySnapshot = (payload: {
      bids: Level[];
      asks: Level[];
      trades: Array<{ id: string; price: number; quantity: number; side: "buy" | "sell"; timestamp: string }>;
      best_bid: number | null;
      best_ask: number | null;
      spread: number | null;
      engine_metrics?: { orders_processed: number; trades_executed: number; avg_match_ns: number; p95_match_ns: number };
    }) => {
      const bestBid = payload.best_bid ?? 0;
      const bestAsk = payload.best_ask ?? 0;
      const mid = bestBid && bestAsk ? +((bestBid + bestAsk) / 2).toFixed(2) : bestBid || bestAsk || 175.43;
      setSnap({
        bids: payload.bids,
        asks: payload.asks,
        trades: payload.trades.map((trade, index) => ({
          ...trade,
          id: Number.parseInt(trade.id.replace(/\D/g, ""), 10) || index,
          ts: Number(trade.timestamp) || Date.parse(trade.timestamp),
        })),
        bestBid,
        bestAsk,
        spread: payload.spread ?? 0,
        mid,
        engineMetrics: payload.engine_metrics ? {
          ordersProcessed: payload.engine_metrics.orders_processed,
          tradesExecuted: payload.engine_metrics.trades_executed,
          avgMatchNs: payload.engine_metrics.avg_match_ns,
          p95MatchNs: payload.engine_metrics.p95_match_ns,
        } : undefined,
      });
      setHistory((current) => [...current.slice(-119), { t: Date.now(), v: mid }]);
    };

    let socket: WebSocket | undefined;
    let retry: number | undefined;
    let disposed = false;
    const connect = () => {
      socket = new WebSocket(`${socketOrigin}/ws/market`);
      socket.addEventListener("message", (event) => applySnapshot(JSON.parse(event.data)));
      socket.addEventListener("close", () => {
        if (!disposed) retry = window.setTimeout(connect, 750);
      });
    };
    connect();
    return () => {
      disposed = true;
      if (retry) window.clearTimeout(retry);
      socket?.close();
    };
  }, []);

  return { snap, history };
}

function Sparkline({ points }: { points: { t: number; v: number }[] }) {
  const { path, area, min, max, last } = useMemo(() => {
    if (points.length < 2) return { path: "", area: "", min: 0, max: 0, last: 0 };
    const vs = points.map((p) => p.v);
    const min = Math.min(...vs);
    const max = Math.max(...vs);
    const range = Math.max(0.01, max - min);
    const w = 1000;
    const h = 260;
    const step = w / (points.length - 1);
    const pts = points.map((p, i) => [i * step, h - ((p.v - min) / range) * (h - 20) - 10] as const);
    const path = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = `${path} L${w},${h} L0,${h} Z`;
    return { path, area, min, max, last: points[points.length - 1].v };
  }, [points]);

  return (
    <div className="relative w-full">
      <svg viewBox="0 0 1000 260" className="w-full h-[260px]" preserveAspectRatio="none">
        <defs>
          <linearGradient id="hlx-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--helix-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--helix-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#hlx-fill)" />
        <path d={path} fill="none" stroke="var(--helix-accent)" strokeWidth="2" />
      </svg>
      <div className="absolute right-2 top-2 helix-mono text-xs helix-panel px-2 py-1 rounded">
        {max.toFixed(2)}
      </div>
      <div className="absolute right-2 bottom-2 helix-mono text-xs helix-panel px-2 py-1 rounded">
        {last.toFixed(2)}
      </div>
      <div className="absolute left-2 bottom-2 helix-mono text-[10px]" style={{ color: "var(--helix-muted)" }}>
        min {min.toFixed(2)}
      </div>
    </div>
  );
}

function fmt(n: number | null | undefined, d = 2) {
  return n == null || Number.isNaN(n) ? "–" : n.toFixed(d);
}

function HelixDashboard() {
  const apiOrigin = gatewayOrigin();
  const { snap, history } = useSimulation();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [price, setPrice] = useState("175.43");
  const [qty, setQty] = useState("100");
  const [status, setStatus] = useState("Ready for simulated execution");
  const [tab, setTab] = useState<"LIVE" | "1H" | "1D">("LIVE");

  const notional = (parseFloat(price) || 0) * (parseInt(qty) || 0);
  const sessionVolume = snap?.trades.reduce((s, t) => s + t.quantity, 0) ?? 0;
  const spreadBps = snap && snap.bestBid ? (snap.spread / snap.bestBid) * 10000 : 0;
  const latencyMicros = (snap?.engineMetrics?.p95MatchNs ?? 0) / 1000;
  const change = history.length > 1 ? ((history[history.length - 1].v - history[0].v) / history[0].v) * 100 : 0;

  const maxBid = Math.max(1, ...(snap?.bids.map((l) => l.size) ?? [1]));
  const maxAsk = Math.max(1, ...(snap?.asks.map((l) => l.size) ?? [1]));

  return (
    <div className="helix-root grid grid-cols-[260px_1fr] min-h-screen">
      {/* Sidebar */}
      <aside className="border-r p-6 flex flex-col gap-8" style={{ borderColor: "var(--helix-border)" }}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border" style={{ borderColor: "oklch(0.78 0.12 80 / .8)", boxShadow: "0 0 18px oklch(0.75 0.12 80 / .22)" }}>
            <img src="/odysseus-mark.png" alt="Odysseus mark" className="w-full h-full object-cover scale-[1.55]" />
          </div>
          <div className="text-lg font-semibold">
            <span className="odysseus-shiny">Odysseus</span><span style={{ color: "var(--helix-muted)" }}>/market</span>
          </div>
        </div>

        <div>
          <div className="helix-eyebrow flex items-center gap-2 mb-4">
            <span className="helix-dot" /> SIMULATION
          </div>
          <nav className="flex flex-col gap-1">
            <a className="helix-nav-item active" href="#overview">▦ Overview</a>
            <a className="helix-nav-item" href="#book">☰ Order book</a>
            <a className="helix-nav-item" href="#tape">⟿ Trade tape</a>
            <a className="helix-nav-item" href="#analytics">▲ Analytics</a>
          </nav>
        </div>

        <div className="mt-auto pt-6 border-t" style={{ borderColor: "var(--helix-border)" }}>
          <p className="helix-eyebrow mb-2">Engine status</p>
          <div className="flex items-center gap-2 mb-3">
            <span className="helix-dot" />
            <strong style={{ color: "var(--helix-buy)" }}>Processing</strong>
            <svg width="60" height="16" viewBox="0 0 60 16" className="ml-1">
              <path
                d="M0 8 L10 8 L14 2 L18 14 L22 4 L26 12 L30 8 L60 8"
                fill="none"
                stroke="var(--helix-buy)"
                strokeWidth="1.5"
              />
            </svg>
          </div>
          <div className="text-xs space-y-1" style={{ color: "var(--helix-muted)" }}>
            <p>Price-time priority</p>
            <p>In-memory simulation</p>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="relative p-8 overflow-hidden">
        <div className="absolute inset-0 helix-grid-bg pointer-events-none" />
        <div className="relative flex flex-col gap-6">
          {/* Header */}
          <header className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <p className="helix-eyebrow mb-2">Instrument / Synthetic market</p>
              <h1 className="text-5xl font-light helix-mono flex items-baseline gap-4">
                <span className="font-semibold odysseus-shiny" style={{ letterSpacing: "0.02em" }}>ODYS</span>
                <span>{fmt(snap?.mid ?? 175.43)}</span>
                <span className="text-lg helix-buy">
                  {change >= 0 ? "+" : ""}
                  {change.toFixed(2)}%
                </span>
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <span className="helix-chip odysseus-electric-border">
                <span className="helix-dot" /> Engine connected
              </span>
              <span className="helix-chip">◈ Paper market</span>
            </div>
          </header>

          {/* Metrics */}
          <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              {
                label: "Mark price",
                value: <CountUp value={snap?.mid ?? 175.43} decimals={2} />,
                extra: <span className="helix-buy text-xs">+$1.28 today</span>,
              },
              {
                label: "Best spread",
                value: <CountUp value={snap?.spread ?? 0.03} decimals={2} prefix="$" />,
                extra: (
                  <div className="flex items-center gap-2 text-xs" style={{ color: "var(--helix-muted)" }}>
                    <span>{spreadBps.toFixed(1)} bps</span>
                    <div className="flex-1 h-[3px] rounded-full" style={{ background: "var(--helix-border)" }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, spreadBps * 10)}%`,
                          background: "var(--helix-accent)",
                        }}
                      />
                    </div>
                    <span className="helix-mono" style={{ color: "var(--helix-text)" }}>
                      {fmt(snap?.spread ?? 0.03)}
                    </span>
                  </div>
                ),
              },
              {
                label: "Session volume",
                value: <CountUp value={sessionVolume / 1000} decimals={2} suffix="K" />,
                extra: <span className="helix-buy text-xs">+18.2% vs avg</span>,
              },
              {
                label: "Engine latency",
                value: (
                  <span>
                    <CountUp value={latencyMicros} decimals={2} /><span className="text-base ml-1" style={{ color: "var(--helix-muted)" }}>µs</span>
                  </span>
                ),
                extra: (
                  <div className="flex items-center gap-2 text-xs" style={{ color: "var(--helix-muted)" }}>
                    p95 engine match
                    <svg width="50" height="14" viewBox="0 0 50 14">
                      <path
                        d="M0 10 L8 8 L14 11 L20 4 L26 9 L32 6 L40 8 L50 3"
                        fill="none"
                        stroke="var(--helix-accent)"
                        strokeWidth="1.3"
                      />
                    </svg>
                  </div>
                ),
              },
            ].map((m, i) => (
              <AnimatedContent key={m.label} delay={i * 70}>
                <SpotlightCard className="helix-panel p-5 h-full">
                  <p className="helix-eyebrow mb-3">{m.label}</p>
                  <div className="text-3xl font-light helix-mono mb-2">{m.value}</div>
                  {m.extra}
                </SpotlightCard>
              </AnimatedContent>
            ))}
          </section>

          {/* Chart + tape */}
          <section className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4" id="overview">
            <article className="helix-panel p-5">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="helix-eyebrow mb-1">Market activity</p>
                  <h2 className="text-xl font-medium">Mid-price stream</h2>
                </div>
                <div className="flex rounded-lg p-1" style={{ background: "var(--helix-panel-2)", border: "1px solid var(--helix-border)" }}>
                  {(["LIVE", "1H", "1D"] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTab(t)}
                      className="px-3 py-1 text-xs rounded-md helix-mono transition-colors"
                      style={{
                        background: tab === t ? "var(--helix-accent)" : "transparent",
                        color: tab === t ? "oklch(0.15 0.02 220)" : "var(--helix-muted)",
                        fontWeight: tab === t ? 600 : 400,
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <Sparkline points={history} />
              <div className="flex items-center justify-between mt-3 text-xs" style={{ color: "var(--helix-muted)" }}>
                <span className="flex items-center gap-2">
                  <span className="helix-dot" style={{ background: "var(--helix-accent)" }} /> Mid price
                </span>
                <span className="helix-mono">Charts by Odysseus</span>
              </div>
            </article>

            <article className="helix-panel p-5 flex flex-col" id="tape">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="helix-eyebrow mb-1">Executions</p>
                  <h2 className="text-xl font-medium">Live trade tape</h2>
                </div>
                <span className="helix-chip text-xs">
                  <span className="helix-dot" /> LIVE
                </span>
              </div>
              <div
                className="grid grid-cols-[1fr_1fr_1fr] helix-eyebrow py-2 border-b"
                style={{ borderColor: "var(--helix-border)" }}
              >
                <span>Time</span>
                <span>Price</span>
                <span className="text-right">Size</span>
              </div>
              <div className="flex flex-col divide-y overflow-hidden" style={{ borderColor: "var(--helix-border)" }}>
                {(snap?.trades.slice(0, 8) ?? []).map((t) => (
                  <div
                    key={t.id}
                    className="grid grid-cols-[1fr_1fr_1fr] py-3 helix-mono text-sm items-center"
                    style={{ borderColor: "var(--helix-border)" }}
                  >
                    <span style={{ color: "var(--helix-muted)" }}>
                      {new Date(t.ts).toLocaleTimeString([], { hour12: false })}
                    </span>
                    <span className={t.side === "buy" ? "helix-buy" : "helix-sell"}>
                      {t.side === "buy" ? "↑" : "↓"} ${t.price.toFixed(2)}
                    </span>
                    <span className="text-right flex items-center justify-end gap-2">
                      {t.quantity}
                      <svg width="28" height="14" viewBox="0 0 28 14">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <rect
                            key={i}
                            x={i * 6}
                            y={14 - (i + 1) * 2.5}
                            width="3"
                            height={(i + 1) * 2.5}
                            fill={t.side === "buy" ? "var(--helix-buy)" : "var(--helix-sell)"}
                            opacity="0.8"
                          />
                        ))}
                      </svg>
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          {/* Book + Order + Engine info */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4" id="book">
            <article className="helix-panel p-5">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="helix-eyebrow mb-1">Limit order book</p>
                  <h2 className="text-lg font-medium">Depth by price</h2>
                </div>
                <span className="helix-chip helix-mono text-xs">ODYS</span>
              </div>
              <div
                className="grid grid-cols-3 helix-eyebrow py-2 border-b"
                style={{ borderColor: "var(--helix-border)" }}
              >
                <span>Price</span>
                <span className="text-right">Size</span>
                <span className="text-right">Total</span>
              </div>
              <div className="flex flex-col-reverse">
                {(snap?.asks.slice(0, 6) ?? []).map((l, i, arr) => {
                  const total = arr.slice(0, i + 1).reduce((s, x) => s + x.size, 0);
                  return (
                    <div key={`a${i}`} className="relative grid grid-cols-3 py-1.5 helix-mono text-sm">
                      <div
                        className="absolute inset-y-0 right-0 helix-bar-sell"
                        style={{ width: `${(l.size / maxAsk) * 100}%` }}
                      />
                      <span className="relative helix-sell">{l.price.toFixed(2)}</span>
                      <span className="relative text-right">{l.size}</span>
                      <span className="relative text-right" style={{ color: "var(--helix-muted)" }}>{total}</span>
                    </div>
                  );
                })}
              </div>
              <div
                className="grid grid-cols-2 gap-4 my-3 py-3 border-y"
                style={{ borderColor: "var(--helix-border)" }}
              >
                <div>
                  <p className="helix-eyebrow mb-1">Best bid</p>
                  <strong className="helix-mono helix-buy text-lg">${fmt(snap?.bestBid)}</strong>
                </div>
                <div className="text-right">
                  <p className="helix-eyebrow mb-1">Best ask</p>
                  <strong className="helix-mono helix-sell text-lg">${fmt(snap?.bestAsk)}</strong>
                </div>
              </div>
              <div className="flex flex-col">
                {(snap?.bids.slice(0, 6) ?? []).map((l, i, arr) => {
                  const total = arr.slice(0, i + 1).reduce((s, x) => s + x.size, 0);
                  return (
                    <div key={`b${i}`} className="relative grid grid-cols-3 py-1.5 helix-mono text-sm">
                      <div
                        className="absolute inset-y-0 right-0 helix-bar-buy"
                        style={{ width: `${(l.size / maxBid) * 100}%` }}
                      />
                      <span className="relative helix-buy">{l.price.toFixed(2)}</span>
                      <span className="relative text-right">{l.size}</span>
                      <span className="relative text-right" style={{ color: "var(--helix-muted)" }}>{total}</span>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="helix-panel p-5">
              <p className="helix-eyebrow mb-1">Order entry</p>
              <h2 className="text-lg font-medium mb-4">Submit a limit order</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setStatus("Submitting to the matching engine…");
                  try {
                    const response = await fetch(`${apiOrigin}/api/orders`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ side, price: Number(price), quantity: Number(qty) }),
                    });
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.detail ?? "Order rejected");
                    setStatus(
                      result.remaining
                        ? `${side.toUpperCase()} order accepted by the C++ engine.`
                        : `${side.toUpperCase()} order accepted by the C++ engine.`,
                    );
                  } catch (error) {
                    setStatus(error instanceof Error ? error.message : "Unable to reach the matching engine.");
                  }
                }}
                className="flex flex-col gap-4"
              >
                <div
                  className="grid grid-cols-2 rounded-lg p-1"
                  style={{ background: "var(--helix-panel-2)", border: "1px solid var(--helix-border)" }}
                >
                  {(["buy", "sell"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSide(s)}
                      className="py-2 rounded-md text-sm capitalize transition-colors"
                      style={{
                        background:
                          side === s
                            ? s === "buy"
                              ? "var(--helix-buy)"
                              : "var(--helix-sell)"
                            : "transparent",
                        color: side === s ? "oklch(0.15 0.02 220)" : "var(--helix-muted)",
                        fontWeight: side === s ? 600 : 400,
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <label className="text-xs flex flex-col gap-2" style={{ color: "var(--helix-muted)" }}>
                  Limit price
                  <div
                    className="flex items-center gap-2 px-3 py-2 rounded-md helix-mono"
                    style={{ background: "var(--helix-panel-2)", border: "1px solid var(--helix-border)", color: "var(--helix-text)" }}
                  >
                    <span style={{ color: "var(--helix-muted)" }}>$</span>
                    <input
                      className="bg-transparent outline-none flex-1"
                      type="number"
                      step="0.01"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                </label>
                <label className="text-xs flex flex-col gap-2" style={{ color: "var(--helix-muted)" }}>
                  Quantity
                  <div
                    className="flex items-center gap-2 px-3 py-2 rounded-md helix-mono"
                    style={{ background: "var(--helix-panel-2)", border: "1px solid var(--helix-border)", color: "var(--helix-text)" }}
                  >
                    <input
                      className="bg-transparent outline-none flex-1"
                      type="number"
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                    />
                    <span className="helix-eyebrow">Shares</span>
                  </div>
                </label>
                <div
                  className="flex items-center justify-between px-3 py-2 rounded-md"
                  style={{ background: "var(--helix-panel-2)", border: "1px solid var(--helix-border)" }}
                >
                  <span className="text-xs" style={{ color: "var(--helix-muted)" }}>Notional</span>
                  <strong className="helix-mono">
                    ${notional.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </div>
                <button
                  type="submit"
                  className="py-3 rounded-md font-semibold flex items-center justify-center gap-2 transition-transform hover:-translate-y-px"
                  style={{
                    background: side === "buy" ? "var(--helix-buy)" : "var(--helix-sell)",
                    color: "oklch(0.15 0.02 220)",
                  }}
                >
                  Place {side} order <span>→</span>
                </button>
                <p className="text-xs helix-mono" style={{ color: "var(--helix-muted)" }}>
                  {status}
                </p>
              </form>
            </article>

            <article className="helix-panel p-5 flex flex-col" id="analytics">
              <p className="helix-eyebrow mb-2">Matching engine</p>
              <h2 className="text-2xl font-medium mb-3 leading-snug">Designed to be explained.</h2>
              <p className="text-sm mb-6" style={{ color: "var(--helix-muted)" }}>
                Every incoming order is matched against the best available price. Orders resting at the same price
                execute FIFO — price-time priority, in-memory.
              </p>
              <div className="flex flex-col gap-3 mt-auto">
                {[
                  ["Order matching", "< 1ms"],
                  ["Model", "Price-time"],
                  ["Safety", "Paper only"],
                    ["Core", "C++20 + WS"],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between py-2 border-b"
                    style={{ borderColor: "var(--helix-border)" }}
                  >
                    <span className="text-xs helix-eyebrow">{k}</span>
                    <strong className="helix-mono text-sm">{v}</strong>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <footer className="text-xs text-center py-4" style={{ color: "var(--helix-muted)" }}>
            Odysseus Market Engine · C++20 portfolio demo · no real market data or money involved
          </footer>
        </div>
      </main>
    </div>
  );
}
