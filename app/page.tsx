import Link from "next/link";
import { repo } from "@/lib/server/context";
import { missingConfig } from "@/lib/server/env";
import { isClosed, isMerged, isLost, isOffer, isPending, isWon } from "@/lib/deals/pipeline";
import type { Deal, Merchant } from "@/types";
import { B2Chart } from "@/components/b2-chart";
import { Banner, Filters, GettingStarted } from "@/components/dashboard-client";

const when = (iso: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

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

function Card({ label, value, sub, subColor, note, color, icon }: { label: string; value: number; sub?: string; subColor?: string; note: string; color: string; icon: React.ReactNode }) {
  return <div className="b2-kpi"><div className="t"><span>{label}</span><span className="ic" style={{ background: color }}>{icon}</span></div><div className="v">{value}</div><div className="s" style={{ color: subColor }}>{sub}</div><div className="f">{note}</div></div>;
}
const Send = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z" /></svg>;
const Chk = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>;
const Cross = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const Offer = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="5" width="16" height="14" rx="3" /><circle cx="12" cy="11" r="2.5" /><path d="M7 17c1-2 9-2 10 0" /></svg>;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  if (missingConfig().some((m) => m.startsWith("GOOGLE"))) return <div className="panel"><h3>Google is not connected yet</h3><p>Add the missing credentials listed in <Link className="link" href="/settings">Settings</Link>.</p></div>;
  const sp = await searchParams;
  const period = ["week", "month", "all", "custom"].includes(sp.period ?? "") ? sp.period! : "week";
  const now = new Date(), today = iso(now);
  const span = period === "month" ? 30 : 7;
  let from = sp.from && period === "custom" ? sp.from : period === "all" ? "" : iso(new Date(+now - (span - 1) * 864e5));
  const to = sp.to && period === "custom" ? sp.to : today;
  if (period === "custom" && !sp.from) from = iso(new Date(+now - 6 * 864e5));
  const [m0, d0, f0] = await Promise.all([repo().list("Merchants"), repo().list("Deals"), repo().list("Funders").catch(() => [])]);
  const merchants = m0 as unknown as Merchant[], deals = (d0 as unknown as Deal[]).filter((d) => !isMerged(d.status));
  const fromMs = from ? Date.parse(from + "T00:00:00") : 0, toMs = Date.parse(to + "T23:59:59");
  const inRange = deals.filter((d) => { const t = Date.parse(d.created_at); return t >= fromMs && t <= toMs; });
  const mm = new Map(merchants.map((m) => [m.merchant_id, m]));
  const offers = deals.filter((d) => isOffer(d.status)), funded = deals.filter((d) => isWon(d.status)), lost = deals.filter((d) => isLost(d.status));
  const weeks = Array.from({ length: 8 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay() - (7 - i) * 7 + 7); return d; });
  const activeFunders = (f0 as unknown as { active: string }[]).filter((f) => f.active === "yes").length;
  return <div>
    <div className="b2-head"><h1>{hello()} Underwriter</h1><Filters period={period} from={from || iso(new Date(2000, 0, 1))} to={to} /></div>
    <Banner />
    <div className="b2-upd"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><u>Last updated {now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</u></div>
    <div className="b2-kpis">
      <Card label="Deals created" value={inRange.length} note="Created during selected period" color="#3b82f6" icon={Send} />
      <Card label="Deals with offers" value={offers.length} sub="—" note="Amounts are not tracked yet" color="#a855f7" icon={Offer} />
      <Card label="Deals funded" value={funded.length} sub="—" subColor="#22c55e" note={offers.length + funded.length ? `${Math.round((funded.length / (offers.length + funded.length)) * 100)}% funded / deals with offers` : "— funded / deals with offers"} color="#22c55e" icon={Chk} />
      <Card label="Deals lost" value={lost.length} note="— of offered deals lost" color="#ec4899" icon={Cross} />
    </div>
    <div className="b2-grid">
      <div className="b2-card"><h3>Deals and outcomes</h3><div className="sub">Grouped by creation week · current outcomes</div><B2Chart deals={deals} weeks={weeks} /></div>
      <div className="b2-card"><h3>Offer outcomes</h3><div className="sub">Deals with at least one received offer</div>
        {offers.length ? <ul className="outcomes" style={{ marginTop: 24 }}>{[["Funded", funded.length, "#22c55e"], ["Lost", lost.length, "#ec4899"], ["Still open", offers.length, "#a855f7"]].map(([l, n, c]) => <li key={String(l)}><i style={{ background: String(c) }} />{l}<b>{n}</b></li>)}</ul> : <div className="b2-empty">No deals with offers in this period</div>}</div>
    </div>
    <GettingStarted steps={[
      { id: "funders", title: "Select your funders", desc: "Choose funders to include in matching and deal submission.", done: activeFunders > 0, href: "/funders" },
      { id: "deal", title: "Submit your first deal", desc: "Create your first deal and match it against funders.", done: deals.length > 0, href: "/deals" },
      { id: "prefs", title: "Adjust preferences", desc: "Review and adjust deal settings to match your preferences.", done: false, href: "/settings" },
      { id: "team", title: "Add team members", desc: "Invite team members to collaborate on deals.", done: false, href: "/settings" },
    ]} />
    <h2 className="ydeals">Your deals</h2>
    <Section title="Action required" dot="#4f86c6" deals={deals.filter((d) => !isClosed(d.status) && !isPending(d.status))} merchants={mm} viewAll="View all deals requiring action" />
    <Section title="Pending deals" dot="#8b9098" deals={deals.filter((d) => isPending(d.status))} merchants={mm} viewAll="View all pending deals" />
    <Section title="Closed deals" dot="#3dd26f" deals={deals.filter((d) => isClosed(d.status))} merchants={mm} closed viewAll="View all closed deals" />
  </div>;
}
