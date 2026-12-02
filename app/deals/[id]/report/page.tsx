import { repo } from "@/lib/server/context";
import { loadDeal } from "@/lib/server/deals";
import { effectiveCategory } from "@/lib/transactions/classify";
import { revenueBySource } from "@/lib/transactions/processors";
import { Badge, Cards, PageHeader, Panel, Table } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { fmt, fmtDate } from "@/lib/money";
import type { Metric } from "@/types";

const show = (m?: Metric) => (!m || m.value === null ? "Not available" : m.unit === "money" ? fmt(m.value) : m.unit === "percent" ? `${m.value}%` : String(m.value));

export default async function Report({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadDeal(repo(), (await params).id);
  const u = d.underwriting, m = (n: string) => u.metrics.find((x) => x.name === n);
  if (!d.transactions.length) return <><PageHeader title="Underwriting report" sub={d.merchant.legal_name} /><div className="empty">No transactions yet, so there is nothing to report.</div></>;
  const monthOf = (txId: string) => u.monthOf.get(txId) ?? "";
  const countBy = (cat: string) => u.months.map((mo) => { const l = d.transactions.filter((t) => effectiveCategory(t) === cat && monthOf(t.tx_id) === mo); return [mo, l.length, fmt(l.reduce((a, t) => a + Math.abs(t.amount), 0))]; });
  const sources = revenueBySource(u.revenue);
  const open = d.positions.filter((p) => p.verification_status !== "rejected");
  const sum = (s: string[]) => open.filter((p) => s.includes(p.verification_status)).reduce((a, p) => a + p.est_monthly_repayment, 0);
  const unrec = d.recon.filter((r) => r.result.status !== "PASS");
  const missing = [
    ...d.matches.flatMap((x) => x.missing.map((y) => `${x.lender_name}: ${y}`)),
    ...(d.matches.length ? [] : ["No lenders are recorded, so lender matching could not run."]),
    ...["time_in_business_months", "credit_score", "industry", "state"].filter((k) => !(d.merchant as unknown as Record<string, string>)[k]).map((k) => `Merchant ${k.replace(/_/g, " ")} is blank`),
  ];
  const warnings = [...d.issues, ...unrec.map((r) => `Statement ${r.statement.statement_id} does not reconcile (${r.result.status})`), ...(u.months.length < 3 ? [`Only ${u.months.length} statement month(s) analysed`] : []), ...(u.partialMonths.length ? ["Some statements cover less than a full month"] : []), ...(d.reviews.filter((r) => r.status === "open").length ? [`${d.reviews.filter((r) => r.status === "open").length} extraction review item(s) are still open`] : [])];

  return <>
    <PageHeader title="Underwriting report" sub={`${d.merchant.legal_name} · ${d.deal.deal_id} · generated from saved application data`}><PrintButton /></PageHeader>
    <Panel title="Merchant and deal"><Table head={["Merchant", "Owner", "Industry", "State", "Deal status", "Statement periods"]} rows={[[d.merchant.legal_name, d.merchant.owner, d.merchant.industry, d.merchant.state, d.deal.status, d.statements.map((s) => `${fmtDate(s.period_start)} – ${fmtDate(s.period_end)}`).join("; ")]]} /></Panel>
    <Panel title="Summary" desc="Calculated from transactions. Not a funding decision."><Cards items={["true_monthly_revenue", "monthly_expenses", "net_monthly_cash_flow", "average_daily_balance", "monthly_debt_obligations", "repayment_capacity"].map((n) => [m(n)?.label ?? n, show(m(n))])} /></Panel>
    <Panel title="Monthly cash flow"><Table head={["Month", "Gross deposits", "True revenue", "Operating", "Card payments", "Debt", "Potential funding", "Unclassified", "Net"]} rows={u.monthly.map((x) => [x.month, fmt(x.deposits), fmt(x.revenue), fmt(x.operating), fmt(x.cards), fmt(x.debt), fmt(x.potential), fmt(x.unresolved), fmt(x.net)])} /></Panel>
    <Panel title="Balances"><Table head={["Measure", "Value"]} rows={["average_daily_balance", "lowest_daily_balance", "highest_daily_balance", "negative_balance_days", "low_balance_days"].map((n) => [m(n)?.label ?? n, show(m(n))])} /></Panel>
    <Panel title="NSF, overdraft and returned payments"><Table head={["Type", "Month", "Count", "Total"]} rows={(["nsf", "overdraft", "returned_payment"] as const).flatMap((c) => countBy(c).map(([mo, n, t]) => [c.replace("_", " "), mo, n, t]))} /></Panel>
    <Panel title="Revenue by source" desc="Processor names are normalised (for example SHIFT and SHIFT4 are one processor)."><Table head={["Source", "Deposits", "Amount", "Share"]} rows={sources.map((s) => [s.source, s.count, fmt(s.amount), `${s.share}%`])} /></Panel>
    <Panel title="Existing debt positions" desc="Confirmed obligations are kept apart from suspected and unverified ones."><Cards items={[["Confirmed / month", fmt(sum(["confirmed"]))], ["Suspected / month", fmt(sum(["suspected"]))], ["Unverified / month", fmt(sum(["unverified"]))]]} />
      <Table empty="None detected." head={["Funder", "Payment", "Frequency", "Est. monthly", "Confidence", "Status", "Payments"]} rows={open.map((p) => [p.funder_name, fmt(p.payment_amount), p.frequency, fmt(p.est_monthly_repayment), p.confidence, <Badge key="s">{p.verification_status}</Badge>, p.payment_count])} /></Panel>
    <Panel title="Risk indicators" desc="Application defaults, not lender requirements."><Table empty="No flags triggered." head={["Risk", "Severity", "Explanation"]} rows={d.risks.map((f) => [f.category, <Badge key="s">{f.severity}</Badge>, f.explanation])} /></Panel>
    <Panel title="Lender matches"><Table empty="No lenders recorded." head={["Lender", "Status", "Met", "Not met", "Missing / review"]} rows={d.matches.map((x) => [x.lender_name, <Badge key="s">{x.status}</Badge>, x.met.join("; "), x.notMet.join("; "), x.missing.join("; ")])} /></Panel>
    <Panel title="Missing information and data confidence"><Table empty="Nothing flagged." head={["Item"]} rows={[...warnings, ...missing].map((w) => [w])} />
      <p className="m">Metrics marked INFERRED (such as repayment capacity) are this application&apos;s own calculations, not B2 Systems&apos; proprietary formulas. A reconciliation PASS does not prove every transaction was extracted or classified correctly.</p></Panel>
  </>;
}
