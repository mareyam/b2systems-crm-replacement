import type { Deal } from "@/types";
import { isOffer, isWon, isLost } from "@/lib/deals/pipeline";

/** Deals grouped by creation week, with the reference's dashed gridlines, axis labels and legend. */
export function B2Chart({ deals, weeks }: { deals: Deal[]; weeks: Date[] }) {
  const b = weeks.map((start) => { const end = +start + 7 * 864e5; const w = deals.filter((d) => { const t = Date.parse(d.created_at); return t >= +start && t < end; });
    return { start, v: [w.length, w.filter((d) => isOffer(d.status)).length, w.filter((d) => isWon(d.status)).length, w.filter((d) => isLost(d.status)).length] }; });
  const max = Math.max(1, ...b.flatMap((x) => x.v));
  const cols = ["#3b82f6", "#a855f7", "#22c55e", "#ec4899"];
  const W = 960, H = 190, L = 28, gw = (W - L) / b.length;
  return <><div className="b2-chart"><svg viewBox={`0 0 ${W} ${H + 24}`} preserveAspectRatio="none" role="img" aria-label="Deals and outcomes by creation week">
    {[max, 0].map((t) => { const y = 6 + (1 - t / max) * (H - 6); return <g key={t}><line x1={L} x2={W} y1={y} y2={y} stroke="#34373d" strokeDasharray="3 3" /><text x="0" y={y + 4} fill="#9aa0a8" fontSize="10">{t}</text></g>; })}
    {b.map((x, i) => <g key={i}>{x.v.map((v, k) => v ? <rect key={k} x={L + i * gw + gw / 2 - 22 + k * 11} y={6 + (1 - v / max) * (H - 6)} width="9" height={(v / max) * (H - 6)} rx="2" fill={cols[k]} /> : null)}
      <text x={L + i * gw + gw / 2} y={H + 16} textAnchor="middle" fill="#9aa0a8" fontSize="10">{x.start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</text></g>)}
  </svg></div>
  <div className="b2-legend">{[["Deals created", 0], ["Deals with offers", 1], ["Funded", 2], ["Lost", 3]].map(([l, k]) => <span key={String(l)}><i style={{ background: cols[Number(k)] }} />{l}</span>)}</div></>;
}
