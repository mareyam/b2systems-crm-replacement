import Link from "next/link";
import type { ReactNode } from "react";
import type { Deal } from "@/types";
import { isLost, isOffer, isWon } from "@/lib/deals/pipeline";
import { Chart, Kpi } from "@/components/dash";

export interface Group { key: string; name: string; sub: string; people?: string; industry?: string; deals: Deal[]; href?: string }
const RANGES = [["week", "Weekly", 7], ["month", "Monthly", 30], ["all", "All time", 0]] as const;
export const rangeOf = (r?: string) => RANGES.find((x) => x[0] === r) ?? RANGES[2];
const day = (d: Date) => d.toLocaleDateString("en-US");
const when = (iso: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const Avatar = ({ n }: { n: string }) => <span className="av">{(n || "?").charAt(0).toUpperCase()}</span>;

/** Shared layout for the Merchants and Applicants pages: header, Performance / Directory tabs, filters. */
export function ContactsView({ base, title, noun, add, groups, tab, range, compareTitle, directoryHead, children }: {
  base: string; title: string; noun: string; add?: ReactNode; groups: Group[]; tab: string; range: string; compareTitle: string; directoryHead: string[]; children?: ReactNode;
}) {
  const sel = rangeOf(range), now = new Date(), from = sel[2] ? new Date(+now - sel[2] * 864e5) : null;
  const all = groups.flatMap((g) => g.deals);
  const deals = all.filter((d) => !from || Date.parse(d.created_at) >= +from);
  const offers = deals.filter((d) => isOffer(d.status)), won = deals.filter((d) => isWon(d.status)), lost = deals.filter((d) => isLost(d.status));
  const weeks = Array.from({ length: 8 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay() - (7 - i) * 7 + 7); return d; });
  const stats = groups.map((g) => { const d = g.deals.filter((x) => !from || Date.parse(x.created_at) >= +from); return { g, n: d.length, o: d.filter((x) => isOffer(x.status)).length, f: d.filter((x) => isWon(x.status)).length, l: d.filter((x) => isLost(x.status)).length }; });
  const link = (extra: Record<string, string>) => `${base}?${new URLSearchParams({ tab, range, ...extra }).toString()}`;
  return <div className="dash">
    <div className="dash-head"><h1>{title}</h1><div className="dash-filters">
      {tab === "performance" && <>{RANGES.map(([k, l]) => <Link key={k} href={link({ range: k })} className={`chip${sel[0] === k ? " on" : ""}`}>{l}</Link>)}<span className="chip date">{from ? `${day(from)} – ${day(now)}` : "All dates"}</span></>}
      {add}</div></div>
    <div className="tabs2"><Link href={link({ tab: "performance" })} className={tab === "performance" ? "on" : ""}>Performance</Link><Link href={link({ tab: "directory" })} className={tab === "directory" ? "on" : ""}>Directory</Link></div>
    {children}
    {tab === "performance" ? <>
      <div className="upd">Last updated {now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</div>
      <div className="kpis">
        <Kpi label="Submissions received" value={deals.length} note="Received during selected period" color="#4f86c6" icon="➤" />
        <Kpi label="Deals with offers" value={offers.length} note="Currently in the Offer stage. Amounts are not tracked yet" color="#9b6bd6" icon="◧" />
        <Kpi label="Deals funded" value={won.length} note="Deals in the Deal won stage" color="#3dd26f" icon="✓" />
        <Kpi label="Deals lost" value={lost.length} note="Deals in the Deal lost stage" color="#ec3f7c" icon="✕" />
      </div>
      <div className="dgrid">
        <div className="dcard"><h3>Submissions and outcomes</h3><p>Grouped by submission week · current outcomes</p><Chart deals={all} weeks={weeks} />
          <div className="legend"><span><i style={{ background: "#4f86c6" }} />Submissions received</span><span><i style={{ background: "#9b6bd6" }} />Deals with offers</span><span><i style={{ background: "#3dd26f" }} />Funded</span><span><i style={{ background: "#ec3f7c" }} />Lost</span></div></div>
        <div className="dcard"><h3>Offer outcomes</h3><p>Deals with at least one sent offer</p><div className="dempty tall">{offers.length ? `${offers.length} deal(s) with an offer` : "No deals with offers in this period"}</div></div>
      </div>
      <h2 className="ydeals" style={{ borderBottom: 0 }}>{compareTitle}</h2>
      <div className="dtable"><table><thead><tr><th>{noun}</th><th><i className="dot" style={{ background: "#4f86c6" }} />Submissions</th><th><i className="dot" style={{ background: "#9b6bd6" }} />Deals with offers</th><th><i className="dot" style={{ background: "#3dd26f" }} />Funded</th><th><i className="dot" style={{ background: "#ec3f7c" }} />Lost</th><th>Funded / offers</th></tr></thead><tbody>
        {stats.map(({ g, n, o, f, l }) => <tr key={g.key}><td>{g.href ? <Link href={g.href} className="mcell"><Avatar n={g.name} /><span><b>{g.name}</b><small>{g.sub}</small></span></Link> : <span className="mcell"><Avatar n={g.name} /><span><b>{g.name}</b><small>{g.sub}</small></span></span>}</td><td className="c">{n}</td><td className="c">{o}</td><td className="c">{f}</td><td className="c">{l}</td><td className="c">{o + f ? `${Math.round((f / (o + f)) * 100)}%` : "—"}<small>{o + f ? "" : "No offers"}</small></td></tr>)}
      </tbody></table>{!groups.length && <div className="dempty">No {noun.toLowerCase()}s yet</div>}<div className="dfoot"><span className="m">{groups.length} {noun}{groups.length === 1 ? "" : "s"}</span></div></div></>
    : <div className="dtable"><table><thead><tr>{directoryHead.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {[...groups].sort((a, b) => lastSeen(b).localeCompare(lastSeen(a))).map((g) => <tr key={g.key}><td>{g.href ? <Link href={g.href} className="mcell"><Avatar n={g.name} /><span><b>{g.name}</b><small>{g.sub}</small></span></Link> : <span className="mcell"><Avatar n={g.name} /><span><b>{g.name}</b><small>{g.sub}</small></span></span>}</td><td>{g.people || "…"}</td><td>{g.industry || "—"}</td><td>{g.deals.filter((d) => !["deal won", "deal lost", "funded", "declined", "closed"].includes(d.status.toLowerCase())).length}</td><td>{when(lastSeen(g))}</td></tr>)}
      </tbody></table>{!groups.length && <div className="dempty">Nothing here yet</div>}<div className="dfoot"><span className="m">Total {groups.length} {noun.toLowerCase()}s</span></div></div>}
  </div>;
}
const lastSeen = (g: Group) => g.deals.map((d) => d.updated_at || d.created_at).sort().pop() ?? "";
