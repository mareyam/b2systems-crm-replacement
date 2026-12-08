"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { byMonth, filterRange, group, lenders, monthLabel, reasonGroup, totals, uniqueDeals, usd, type SDeal, type SFunded } from "@/lib/stats/metrics";
import { Bars, Panel, XY } from "./charts";
import { Table, type Column } from "./table";

const GREEN = "#00F000", YELLOW = "#FFFF00", RED = "#F04438", BLUE = "#3478C5";
type Drill = "funded" | "approved" | "declined" | "pending" | "requested" | "commission" | "all";
const pct = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)}%`);
const count = (n: number) => n.toLocaleString("en-US");
const lastDay = (m: string) => `${m}-${new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()}`;
const shift = (m: string, by: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);

export function StatsView({ deals, funded, readAt, duplicates, headline }: { deals: SDeal[]; funded: SFunded[]; readAt: string; duplicates: string[]; headline: Record<string, number> }) {
  const router = useRouter(), [busy, startRefresh] = useTransition(), [failed, setFailed] = useState("");
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [drill, setDrill] = useState<Drill | null>(null), [updated, setUpdated] = useState("");
  const drillRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setUpdated(new Date(readAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })); }, [readAt]); // in the viewer's own time zone
  useEffect(() => { if (drill) drillRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [drill]);

  const months = [...new Set([...deals, ...funded].map((r) => r.month))].filter(Boolean).sort();
  const d = filterRange(deals, from, to), f = filterRange(funded, from, to);
  const t = totals(d, f), trend = byMonth(d, f), labels = trend.map((m) => monthLabel(m.month).replace(" 20", " ’"));

  // the period before: the same number of whole months just ahead of the selection, only when the sheet has all of them
  const whole = from && to && from.endsWith("-01") && to === lastDay(to.slice(0, 7));
  let before: ReturnType<typeof totals> | null = null, beforeName = "";
  if (whole) {
    const span = months.filter((m) => m >= from.slice(0, 7) && m <= to.slice(0, 7)).length;
    const prev = Array.from({ length: span }, (_, i) => shift(from.slice(0, 7), i - span));
    if (span && prev.every((m) => months.includes(m))) {
      before = totals(deals.filter((x) => prev.includes(x.month)), funded.filter((x) => prev.includes(x.month)));
      beforeName = span === 1 ? monthLabel(prev[0]) : `previous ${span} months`;
    }
  }
  const change = (key: keyof typeof t, goodUp = true, points = false) => {
    if (!before) return null;
    const a = t[key], b = before[key];
    if (a === null || b === null || (!points && !b)) return null;
    const diff = points ? a - b : ((a - b) / b) * 100;
    return <span style={{ color: diff === 0 ? "#aaa" : diff > 0 === goodUp ? GREEN : RED }}>{diff >= 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(points ? 1 : 0)}{points ? " pts" : "%"} <small>vs {beforeName}</small></span>;
  };

  const cards: { label: string; value: string; color: string; hint: string; delta: React.ReactNode; open: Drill }[] = [
    { label: "Total funded amount", value: usd(t.fundedAmount), color: GREEN, hint: "Consolidations count at ½", delta: change("fundedAmount"), open: "funded" },
    { label: "Total funded deals", value: count(t.fundedCount), color: GREEN, hint: "One per funding", delta: change("fundedCount"), open: "funded" },
    { label: "Total approved amount", value: usd(t.approvedAmount), color: YELLOW, hint: "Largest offer per merchant", delta: change("approvedAmount"), open: "approved" },
    { label: "Total declined deals", value: count(t.declined), color: RED, hint: "No lender approved or still open", delta: change("declined", false), open: "declined" },
    { label: "Pending submissions", value: count(t.pending), color: YELLOW, hint: "Submitted, no offer yet", delta: change("pending", false), open: "pending" },
    { label: "Total requested funding", value: usd(t.requestedAmount), color: "#fff", hint: `Written for ${count(t.requestedKnown)} of ${count(t.submissions)} merchants`, delta: change("requestedAmount"), open: "requested" },
    { label: "Total commissions", value: usd(t.commissions), color: GREEN, hint: `Written for ${t.commissionsKnown} of ${t.fundedCount} fundings`, delta: change("commissions"), open: "commission" },
    { label: "Average funded amount", value: usd(t.average), color: "#fff", hint: "Funded amount ÷ funded deals", delta: change("average"), open: "funded" },
    { label: "Approval rate", value: pct(t.approvalRate), color: YELLOW, hint: `${count(t.approvedDeals)} of ${count(t.submissions)} merchants`, delta: change("approvalRate", true, true), open: "approved" },
    { label: "Funding conversion rate", value: pct(t.conversionRate), color: GREEN, hint: `${count(t.fundedDeals)} of ${count(t.submissions)} merchants`, delta: change("conversionRate", true, true), open: "all" },
  ];

  const unique = uniqueDeals(d);
  const declines = d.flatMap((x) => x.offers.filter((o) => o.state === "Declined" && o.lender && o.lender.length <= 40).map((o) => ({ merchant: x.business, lender: o.lender, reason: o.reason, group: reasonGroup(o.reason), date: x.date || monthLabel(x.month), amount: x.requested, status: x.status })));
  const L = lenders(d, f);

  const dealColumns: Column[] = [{ key: "date", label: "Date" }, { key: "merchant", label: "Merchant" }, { key: "status", label: "Deal status" }, { key: "requested", label: "Requested", money: true }, { key: "approved", label: "Approved", money: true }, { key: "lenders", label: "Lenders", num: true }];
  const fundedColumns: Column[] = [{ key: "date", label: "Funded date" }, { key: "merchant", label: "Merchant" }, { key: "lender", label: "Lender" }, { key: "amount", label: "Funded amount", money: true }, { key: "counted", label: "Counted", money: true }, { key: "commission", label: "Commission", money: true }, { key: "type", label: "Type" }];
  const drillRows = () => {
    if (drill === "funded" || drill === "commission") return { columns: fundedColumns, rows: [...f].sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ date: x.date, merchant: x.business, lender: x.lender, amount: x.amount, counted: x.counted, commission: x.commission, type: x.consolidation ? "Consolidation" : x.renewal ? "Renewal" : "New" })) };
    const keep = unique.filter((x) => drill === "all" || (drill === "approved" ? x.status === "Approved" || x.status === "Funded" : drill === "declined" ? x.status === "Declined" : drill === "pending" ? x.status === "Pending" : x.requested !== null));
    return { columns: dealColumns, rows: keep.sort((a, b) => b.month.localeCompare(a.month) || b.date.localeCompare(a.date)).map((x) => ({ date: x.date || monthLabel(x.month), merchant: x.business, status: x.status, requested: x.requested, approved: x.approved, lenders: x.offers.length })) };
  };
  const drillTitle: Record<Drill, string> = { funded: "Funded deals", commission: "Commissions by funded deal", approved: "Approved merchants", declined: "Declined merchants", pending: "Pending merchants", requested: "Merchants with a requested amount", all: "All merchants" };

  const refresh = async () => {
    setFailed("");
    const res = await fetch("/api/stats/refresh", { method: "POST" }).catch(() => null);
    if (!res?.ok) return setFailed("Could not refresh. Try again.");
    startRefresh(() => router.refresh());
  };
  const isMonth = (m: string) => from === `${m}-01` && to === lastDay(m);
  const differs = Object.entries(headline).filter(([m, v]) => v !== totals([], funded.filter((x) => x.month === m)).fundedAmount).sort();

  return <div className="st">
    <header className="st-head">
      <div><h1>Funding Statistics</h1><p>{updated ? `Last updated ${updated}` : " "}</p></div>
      <div className="st-range">
        <label>From<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className="st-refresh" onClick={refresh} disabled={busy}>{busy ? "Refreshing…" : "↻ Refresh"}</button>
      </div>
    </header>
    {failed && <p role="alert" style={{ color: RED }}>{failed}</p>}
    <nav className="st-tabs">
      <button type="button" className={!from && !to ? "on" : ""} onClick={() => { setFrom(""); setTo(""); }}>All time</button>
      {months.map((m) => <button type="button" key={m} className={isMonth(m) ? "on" : ""} onClick={() => { setFrom(`${m}-01`); setTo(lastDay(m)); }}>{monthLabel(m)}</button>)}
    </nav>

    <div className="st-kpis">{cards.map((c) => <button type="button" key={c.label} className="st-kpi" onClick={() => setDrill(c.open)}>
      <span>{c.label}</span><strong style={{ color: c.color }}>{c.value}</strong>{c.delta}<small>{c.hint}</small></button>)}</div>

    {drill && <div ref={drillRef}><Panel title={drillTitle[drill]} hint="For the dates selected above" wide>
      <button type="button" className="st-close" onClick={() => setDrill(null)}>Close ✕</button>
      <Table key={drill} name="these deals" {...drillRows()} />
    </Panel></div>}

    <div className="st-charts">
      <Panel title="Monthly funding volume" wide><XY labels={labels} format={usd} series={[{ name: "Funded amount", color: GREEN, values: trend.map((m) => m.fundedAmount) }]} /></Panel>
      <Panel title="Funded vs approved vs declined" hint="Merchants"><XY labels={labels} series={[{ name: "Funded", color: GREEN, values: trend.map((m) => m.fundedDeals) }, { name: "Approved, not funded", color: YELLOW, values: trend.map((m) => m.approvedDeals - m.fundedDeals) }, { name: "Declined", color: RED, values: trend.map((m) => m.declined) }]} /></Panel>
      <Panel title="Monthly deal count"><XY line labels={labels} series={[{ name: "Submitted merchants", color: YELLOW, values: trend.map((m) => m.submissions) }, { name: "Funded deals", color: GREEN, values: trend.map((m) => m.fundedCount) }]} /></Panel>
      <Panel title="Funding by lender" hint="Top 10, by amount"><Bars color={GREEN} format={usd} data={L.filter((l) => l.funded).slice(0, 10).map((l) => ({ label: l.name, value: l.amount }))} /></Panel>
      <Panel title="Funding by product" hint="By payment type, and new or renewal"><Bars color={YELLOW} format={usd} data={group(f, (x) => x.product, (x) => x.counted)} /><Bars color={BLUE} format={usd} data={group(f, (x) => (x.renewal ? "Renewal" : "New funding"), (x) => x.counted)} /></Panel>
      <Panel title="Monthly commissions"><XY labels={labels} format={usd} series={[{ name: "Commission", color: GREEN, values: trend.map((m) => m.commissions) }]} /></Panel>
      <Panel title="Approval rate trends"><XY line labels={labels} format={(n) => `${n.toFixed(0)}%`} series={[{ name: "Approval rate", color: YELLOW, values: trend.map((m) => m.approvalRate) }, { name: "Funding conversion", color: GREEN, values: trend.map((m) => m.conversionRate) }]} /></Panel>
      <Panel title="Declined reasons" hint="Lender declines, grouped from the written reason" wide><Bars color={RED} data={group(declines, (x) => x.group)} /></Panel>
    </div>

    <Panel title="Lender performance" wide><Table name="lenders" rows={L} columns={[{ key: "name", label: "Lender" }, { key: "submitted", label: "Applications", num: true }, { key: "approved", label: "Approved", num: true }, { key: "declined", label: "Declined", num: true }, { key: "funded", label: "Funded deals", num: true }, { key: "amount", label: "Total funded", money: true }, { key: "average", label: "Average funding", money: true }, { key: "commission", label: "Commission", money: true }]} /></Panel>
    <Panel title="Monthly performance" wide><Table name="months" rows={[...trend].reverse().map((m) => ({ month: m.month, submitted: m.submissions, approved: m.approvedDeals, declined: m.declined, funded: m.fundedCount, amount: m.fundedAmount, commission: m.commissions }))}
      columns={[{ key: "month", label: "Month" }, { key: "submitted", label: "Submitted", num: true }, { key: "approved", label: "Approved", num: true }, { key: "declined", label: "Declined", num: true }, { key: "funded", label: "Funded deals", num: true }, { key: "amount", label: "Funded amount", money: true }, { key: "commission", label: "Commissions", money: true }]} /></Panel>
    <Panel title="Declined deal analysis" hint="Each lender decline. “Deal status” shows where the merchant ended up." wide><Table name="declines" rows={declines} columns={[{ key: "merchant", label: "Merchant" }, { key: "lender", label: "Lender" }, { key: "reason", label: "Decline reason" }, { key: "date", label: "Date" }, { key: "amount", label: "Requested amount", money: true }, { key: "status", label: "Deal status" }]} /></Panel>

    <details className="st-checks"><summary>Data checks</summary>
      <p>Duplicate funded rows left out: {duplicates.length ? duplicates.join("; ") : "none"}.</p>
      <p>Months where the “Total Funded” typed on the tab differs from the funded deals list: {differs.length ? differs.map(([m, v]) => `${monthLabel(m)} (tab ${usd(v)}, list ${usd(totals([], funded.filter((x) => x.month === m)).fundedAmount)})`).join("; ") : "none"}.</p>
      <p>Fundings counted at half as consolidations: {funded.filter((x) => x.consolidation).length || "none are marked as a consolidation"}.</p>
    </details>
  </div>;
}
