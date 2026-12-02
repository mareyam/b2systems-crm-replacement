"use client";
import { useState } from "react";
import type { ChartSeries, Point } from "@/lib/underwriting/series";

type Mode = "daily" | "weekly" | "monthly";
const COPY: Record<Mode, { sub: string; bal: string }> = {
  daily: { sub: "Daily true revenue, expenses, and end-of-day balance from reconciled statements.", bal: "End-of-day balance" },
  weekly: { sub: "Weekly true revenue, expenses, and average daily balance from reconciled statements.", bal: "Avg. daily balance" },
  monthly: { sub: "Monthly true revenue, expenses, and average daily balance from reconciled statements.", bal: "Avg. daily balance" },
};
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tick = (v: number) => `$${v / 1000}k`;
const STEPS = [1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 250000, 500000, 1000000];

/** Smooth path through the balance points (Catmull-Rom converted to cubic Béziers). */
function smooth(p: [number, number][]) {
  if (p.length < 2) return "";
  return p.map((pt, i) => { if (!i) return `M${pt[0]},${pt[1]}`; const a = p[i - 2] ?? p[i - 1], b = p[i - 1], c = pt, d = p[i + 1] ?? c;
    return `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (d[0] - b[0]) / 6},${c[1] - (d[1] - b[1]) / 6} ${c[0]},${c[1]}`; }).join(" ");
}

/** Revenue, expenses and balance with a Daily / Weekly / Monthly switch and a hover tooltip. */
export function RevenueChart({ series, initial = "weekly", footer }: { series: ChartSeries; initial?: Mode; footer?: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>(initial), [hover, setHover] = useState<number | null>(null);
  const pts: Point[] = series[mode];
  const max = Math.max(1, ...pts.flatMap((p) => [p.revenue, p.expenses, p.balance ?? 0])), step = STEPS.find((s) => max / s <= 7) ?? STEPS[STEPS.length - 1], top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const W = 1000, H = 300, L = 62, R = 14, T = 14, gw = (W - L - R) / Math.max(1, pts.length), y = (v: number) => T + (1 - v / top) * (H - T), cx = (i: number) => L + i * gw + gw / 2;
  const bw = Math.max(3, Math.min(34, gw * (mode === "daily" ? 0.32 : 0.28)));
  const line = pts.map((p, i) => (p.balance === null ? null : ([cx(i), y(p.balance)] as [number, number]))).filter((x): x is [number, number] => !!x);
  const every = mode === "daily" ? Math.ceil(pts.length / 10) : Math.ceil(pts.length / 8);
  const h = hover === null ? null : pts[hover];
  const left = hover === null ? 0 : Math.min(78, Math.max(2, (cx(hover) / W) * 100 - 14));
  return <>
    <div className="so-t row"><div><b>Revenue, expenses &amp; balance</b><span>{COPY[mode].sub}</span></div>
      <select className="rc-sel" value={mode} onChange={(e) => { setMode(e.target.value as Mode); setHover(null); }} aria-label="Chart period"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></div>
    {pts.length ? <div className="rc" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H + 34}`} role="img" aria-label={`${mode} revenue, expenses and balance`}>
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#3a3d43" strokeDasharray="5 5" /><text x={L - 10} y={y(v) + 4} textAnchor="end" fill="#9aa0a8" fontSize="14">{tick(v)}</text></g>)}
        {hover !== null && <rect x={L + hover * gw} y={T} width={gw} height={H - T} fill="#ffffff" opacity="0.06" />}
        {pts.map((p, i) => <g key={p.key}>
          {p.revenue > 0 && <rect x={cx(i) - bw - 1} y={y(p.revenue)} width={bw} height={Math.max(1, H - y(p.revenue))} rx="2" fill="#3b6fb0" />}
          {p.expenses > 0 && <rect x={cx(i) + 1} y={y(p.expenses)} width={bw} height={Math.max(1, H - y(p.expenses))} rx="2" fill="#6b6f77" />}
          {i % every === 0 && <text x={cx(i)} y={H + 24} textAnchor="middle" fill="#9aa0a8" fontSize="14">{p.label}</text>}</g>)}
        {line.length > 1 && <path d={smooth(line)} fill="none" stroke="#4cc864" strokeWidth="3" strokeLinecap="round" />}
        {line.map((pt, i) => <circle key={i} cx={pt[0]} cy={pt[1]} r={pts.length > 40 ? 2.5 : 4} fill="#4cc864" />)}
        {pts.map((p, i) => <rect key={`h${p.key}`} x={L + i * gw} y={T} width={gw} height={H - T} fill="transparent" onMouseEnter={() => setHover(i)} onMouseMove={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${p.title}: revenue ${money(p.revenue)}, expenses ${money(p.expenses)}`} />)}
      </svg>
      {h && <div className="rc-tip" style={{ left: `${left}%` }}><b>{h.title}</b>
        <div><i style={{ background: "#3b6fb0" }} />True revenue<span>{money(h.revenue)}</span></div>
        <div><i style={{ background: "#6b6f77" }} />Expenses<span>{money(h.expenses)}</span></div>
        <div><i style={{ background: "#4cc864" }} />{COPY[mode].bal}<span>{h.balance === null ? "—" : money(h.balance)}</span></div></div>}
    </div> : <div className="dempty">No daily data for this statement</div>}
    <div className="so-leg"><span><i className="b" />True revenue</span><span><i className="y" />Expenses</span><span><i className="g" />{COPY[mode].bal}</span><em>Select a period ⓘ</em></div>
    {footer}
  </>;
}
