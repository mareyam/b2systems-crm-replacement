"use client";
import { useState } from "react";

export type Series = { name: string; color: string; values: (number | null)[] };
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : `${+n.toFixed(0)}`);
const Empty = () => <div className="st-empty">No data for these dates.</div>;

export const Panel = ({ title, hint, children, wide }: { title: string; hint?: string; children: React.ReactNode; wide?: boolean }) =>
  <section className={`st-panel${wide ? " wide" : ""}`}><header><h3>{title}</h3>{hint && <small>{hint}</small>}</header>{children}</section>;

/** Grouped bars or lines by month, with the figures of the month under the pointer shown in the legend. */
export function XY({ labels, series, line, format = short }: { labels: string[]; series: Series[]; line?: boolean; format?: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 640, H = 230, L = 48, B = 24, T = 8;
  if (!labels.length || series.every((s) => s.values.every((v) => !v))) return <Empty />;
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0))) * 1.08, step = (W - L) / labels.length;
  const x = (i: number) => L + step * i + step / 2, y = (v: number) => T + (H - T - B) * (1 - v / max), bw = Math.min(20, (step * 0.72) / series.length);
  return <div onMouseLeave={() => setAt(null)}>
    <div className="st-legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}{at !== null && <b>{s.values[at] === null ? "—" : format(s.values[at]!)}</b>}</span>)}{at !== null && <em>{labels[at]}</em>}</div>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(", ")}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} className="st-grid" /><text x={L - 6} y={y(max * f) + 3} textAnchor="end">{short(max * f)}</text></g>)}
      {at !== null && <rect x={L + step * at} y={T} width={step} height={H - T - B} className="st-hover" />}
      {line ? series.map((s) => <g key={s.name}><polyline fill="none" stroke={s.color} strokeWidth="2.2" points={s.values.flatMap((v, i) => (v === null ? [] : [`${x(i)},${y(v)}`])).join(" ")} />{s.values.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={at === i ? 4.5 : 3} fill={s.color} />)}</g>)
        : series.map((s, k) => s.values.map((v, i) => <rect key={`${k}-${i}`} x={x(i) - (bw * series.length) / 2 + bw * k} y={y(v ?? 0)} width={Math.max(1, bw - 1.5)} height={Math.max(0, y(0) - y(v ?? 0))} rx="2" fill={s.color} />))}
      {labels.map((l, i) => <g key={l}>{(labels.length <= 9 || i % Math.ceil(labels.length / 9) === 0) && <text x={x(i)} y={H - 8} textAnchor="middle">{l}</text>}<rect x={L + step * i} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} /></g>)}
    </svg>
  </div>;
}

export function Bars({ data, color, format = short }: { data: { label: string; value: number }[]; color: string; format?: (n: number) => string }) {
  if (!data.length) return <Empty />;
  const max = Math.max(...data.map((d) => d.value), 1);
  return <div className="st-bars">{data.map((d) => <div key={d.label} title={`${d.label}: ${format(d.value)}`}><span>{d.label}</span><i><b style={{ width: `${(d.value / max) * 100}%`, background: color }} /></i><em>{format(d.value)}</em></div>)}</div>;
}
