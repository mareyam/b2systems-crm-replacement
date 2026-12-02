import Link from "next/link";
import { repo } from "@/lib/server/context";
import { missingConfig } from "@/lib/server/env";
import { isClosed, isLost, isOffer, isPending, isWon } from "@/lib/deals/pipeline";
import type { Deal, Merchant } from "@/types";
import { Chart, Kpi } from "@/components/dash";

const RANGES = [["week", "Weekly", 7], ["month", "Monthly", 30], ["all", "All time", 0]] as const;
const day = (d: Date) => d.toLocaleDateString("en-US");
const when = (iso: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

function Section({ title, dot, deals, merchants, closed, viewAll }: { title: string; dot: string; deals: Deal[]; merchants: Map<string, Merchant>; closed?: boolean; viewAll: string }) {
  const sorted = [...deals].sort((a, b) => (closed ? (b.updated_at ?? "").localeCompare(a.updated_at ?? "") : b.created_at.localeCompare(a.created_at)));
  return <section className="dsec"><h3><i style={{ background: dot }} />{title}</h3>
    <div className="dtable"><div className="dcap">{title}</div><div className="dshow">Showing {deals.length} deal{deals.length === 1 ? "" : "s"}</div>
      {deals.length ? <table><thead><tr><th>Merchant</th><th>Primary applicant</th><th>Deal owner</th><th>Status</th>{closed && <th>Funded amount</th>}<th>{closed ? "Closed at" : "Created at"}</th></tr></thead><tbody>
        {sorted.slice(0, 8).map((d) => { const m = merchants.get(d.merchant_id); const nm = m?.legal_name ?? d.merchant_id; return <tr key={d.deal_id}>
          <td><Link href={`/deals/${d.deal_id}`} className="mcell"><span className="av">{nm.charAt(0)}</span><span><b>{nm}</b><small>{[m?.state].filter(Boolean).join(", ") || "—"}</small></span></Link></td>
          <td>{m?.owner || "—"}<small>{m?.email}</small></td><td>—</td>
          <td><span className="pill"><i />{d.status || "unset"}</span></td>{closed && <td>—</td>}<td>{when(closed ? d.updated_at : d.created_at)}</td></tr>; })}
      </tbody></table> : <div className="dempty">No deals found</div>}
      <div className="dfoot"><Link href="/deals" className="vall">{viewAll}</Link></div></div></section>;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  if (missingConfig().some((m) => m.startsWith("GOOGLE"))) return <div className="panel"><h3>Google is not connected yet</h3><p>Add the missing credentials listed in <Link className="link" href="/settings">Settings</Link>.</p></div>;
  const { range = "all" } = await searchParams;
  const sel = RANGES.find((r) => r[0] === range) ?? RANGES[2];
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const merchants = m0 as unknown as Merchant[], deals = d0 as unknown as Deal[];
  const now = new Date(), from = sel[2] ? new Date(+now - sel[2] * 864e5) : null;
  const inRange = deals.filter((d) => !from || Date.parse(d.created_at) >= +from);
  const mm = new Map(merchants.map((m) => [m.merchant_id, m]));
  const offers = deals.filter((d) => isOffer(d.status)), funded = deals.filter((d) => isWon(d.status)), lost = deals.filter((d) => isLost(d.status));
  const weeks = Array.from({ length: 8 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay() - (7 - i) * 7 + 7); return d; });
  const ts = deals.map((d) => Date.parse(d.created_at)).filter(Number.isFinite);
  return <div className="dash">
    <div className="dash-head"><h1>{hello()}</h1>
      <div className="dash-filters">{RANGES.map(([k, label]) => <Link key={k} href={`/?range=${k}`} className={`chip${sel[0] === k ? " on" : ""}`}>{label}</Link>)}<span className="chip date">{from ? `${day(from)} – ${day(now)}` : ts.length ? `${day(new Date(Math.min(...ts)))} – ${day(now)}` : "All dates"}</span></div></div>
    <div className="upd">Last updated {now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</div>
    <div className="kpis">
      <Kpi label="Deals created" value={inRange.length} note="Created during selected period" color="#4f86c6" icon="➤" />
      <Kpi label="Deals with offers" value={offers.length} note="Currently in the Offer stage. Amounts are not tracked yet" color="#9b6bd6" icon="◧" />
      <Kpi label="Deals funded" value={funded.length} note="Deals in the Deal won stage" color="#3dd26f" icon="✓" />
      <Kpi label="Deals lost" value={lost.length} note="Deals in the Deal lost stage" color="#ec3f7c" icon="✕" />
    </div>
    <div className="dgrid">
      <div className="dcard"><h3>Deals and outcomes</h3><p>Grouped by creation week · current outcomes</p><Chart deals={deals} weeks={weeks} />
        <div className="legend"><span><i style={{ background: "#4f86c6" }} />Deals created</span><span><i style={{ background: "#9b6bd6" }} />Deals with offers</span><span><i style={{ background: "#3dd26f" }} />Funded</span><span><i style={{ background: "#ec3f7c" }} />Lost</span></div></div>
      <div className="dcard"><h3>Offer outcomes</h3><p>Deals with at least one received offer</p>
        {offers.length ? <ul className="outcomes">{[["Funded", funded.length, "#3dd26f"], ["Lost", lost.length, "#ec3f7c"], ["Still open", Math.max(0, offers.length - funded.length - lost.length), "#9b6bd6"]].map(([l, n, c]) => <li key={String(l)}><i style={{ background: String(c) }} />{l}<b>{n}</b></li>)}</ul> : <div className="dempty tall">No deals with offers in this period</div>}</div>
    </div>
    <h2 className="ydeals">Your deals</h2>
    <Section title="Action required" dot="#4f86c6" deals={deals.filter((d) => !isClosed(d.status) && !isPending(d.status))} merchants={mm} viewAll="View all deals requiring action" />
    <Section title="Pending deals" dot="#8b9098" deals={deals.filter((d) => isPending(d.status))} merchants={mm} viewAll="View all pending deals" />
    <Section title="Closed deals" dot="#3dd26f" deals={deals.filter((d) => isClosed(d.status))} merchants={mm} closed viewAll="View all closed deals" />
  </div>;
}
