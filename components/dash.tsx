import type { Deal } from "@/types";
import { isOffer, isWon, isLost } from "@/lib/deals/pipeline";

export function Kpi({ label, value, note, color, icon }: { label: string; value: number; note: string; color: string; icon: string }) {
  return <div className="kpi"><div className="kpi-top"><span>{label}</span><i style={{ background: color }}>{icon}</i></div><b>{value}</b><div className="kpi-note">{note}</div></div>;
}

export function Chart({ deals, weeks }: { deals: Deal[]; weeks: Date[] }) {
  const buckets = weeks.map((start) => { const end = new Date(+start + 7 * 864e5); const inW = deals.filter((d) => { const t = Date.parse(d.created_at); return t >= +start && t < +end; }); return { start, created: inW.length, offers: inW.filter((d) => isOffer(d.status)).length, funded: inW.filter((d) => isWon(d.status)).length, lost: inW.filter((d) => isLost(d.status)).length }; });
  const max = Math.max(1, ...buckets.flatMap((b) => [b.created, b.offers, b.funded, b.lost]));
  const W = 760, H = 220, gw = W / buckets.length;
  const cols = ["#4f86c6", "#9b6bd6", "#3dd26f", "#ec3f7c"];
  return <svg viewBox={`0 0 ${W + 40} ${H + 40}`} className="chart" role="img" aria-label="Deals and outcomes by creation week">
    {[0, max].map((v) => <g key={v}><line x1="30" x2={W + 30} y1={H - (v / max) * H + 10} y2={H - (v / max) * H + 10} stroke="#2a2d33" strokeDasharray="4 4" /><text x="0" y={H - (v / max) * H + 14} fill="#8b9098" fontSize="11">{v}</text></g>)}
    {buckets.map((b, i) => <g key={i}>{[b.created, b.offers, b.funded, b.lost].map((v, k) => <rect key={k} x={30 + i * gw + gw / 2 - 28 + k * 15} y={H - (v / max) * H + 10} width="12" height={(v / max) * H} rx="2" fill={cols[k]} />)}<text x={30 + i * gw + gw / 2} y={H + 30} textAnchor="middle" fill="#8b9098" fontSize="11">{b.start.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</text></g>)}
  </svg>;
}

