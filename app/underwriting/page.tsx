import { selectDeal } from "@/components/deal-picker";
import { Badge, Cards, PageHeader, Panel, Table } from "@/components/ui";
import { ActionButton, StatusSelect } from "@/components/actions";
import { Evidence } from "@/components/evidence";
import { fmt } from "@/lib/money";
import type { Metric } from "@/types";
const show = (m: Metric) => (m.value === null ? "Not available" : m.unit === "money" ? fmt(m.value) : m.unit === "percent" ? `${m.value}%` : String(m.value));
export default async function Page({ searchParams }: { searchParams: Promise<{ deal?: string }> }) {
  const { picker, data: d } = await selectDeal("/underwriting", (await searchParams).deal);
  if (!d || !d.transactions.length) return <><PageHeader title="Underwriting" />{picker}<div className="empty">No transactions to analyse yet.</div></>;
  const u = d.underwriting, m = (n: string) => u.metrics.find((x) => x.name === n)!;
  const url = `/api/deals/${encodeURIComponent(d.deal.deal_id)}`;
  const unrec = d.recon.filter((r) => r.result.status !== "PASS").length;
  return <><PageHeader title="Underwriting" sub={`${d.merchant.legal_name} · ${u.months.length} statement month(s): ${u.months.join(", ")}`}><ActionButton url={`${url}/analysis`} label="Run analysis and save" primary /></PageHeader>{picker}
    {(u.months.length < 3 || unrec > 0 || u.partialMonths.length > 0) && <div className="overall mid">{u.months.length < 3 && "Limited history. "}{unrec > 0 && `${unrec} statement(s) not reconciled. `}{u.partialMonths.length > 0 && "Some statements cover less than a full month."}</div>}
    <Panel title="Underwriting summary" desc="Calculated from current transactions and classifications. Not a funding decision.">
      <Cards items={["true_monthly_revenue", "net_monthly_cash_flow", "average_daily_balance", "monthly_debt_obligations", "repayment_capacity"].map((n) => [m(n).label, show(m(n))])} />
      <p>{d.risks.filter((r) => r.severity === "high").length} high, {d.risks.filter((r) => r.severity === "medium").length} medium and {d.risks.filter((r) => r.severity === "low").length} low severity flag(s). {d.positions.filter((p) => ["unverified", "suspected"].includes(p.verification_status)).length} position(s) unverified.</p>
    </Panel>
    <Panel title="Cash flow by month"><Table head={["Month", "Deposits", "True revenue", "Expenses", "Net"]} rows={u.monthly.map((x) => [x.month, fmt(x.deposits), fmt(x.revenue), fmt(x.expenses), fmt(x.net)])} /></Panel>
    <Panel title="Financial metrics and debt analysis"><Table head={["Metric", "Value", "Method", "Supporting"]} rows={u.metrics.map((x) => [x.label, show(x), <span key="m" className="m">{x.method}</span>, <Evidence key="e" ids={x.source_tx_ids} all={d.transactions} />])} /></Panel>
    <Panel title="Existing funding positions" desc="Change verification on the Transaction Analysis page."><Table empty="None detected." head={["Funder", "Est. monthly", "Confidence", "Status", "Supporting"]} rows={d.positions.map((p) => [p.funder_name, fmt(p.est_monthly_repayment), p.confidence, <Badge key="s">{p.verification_status}</Badge>, <Evidence key="e" ids={p.supporting_tx_ids} all={d.transactions} />])} /></Panel>
    <Panel title="Risk flags" desc="Thresholds are application defaults, not lender requirements."><Table empty="No flags triggered." head={["Risk", "Severity", "Explanation", "Evidence", "Review"]} rows={d.risks.map((f) => [f.category, <Badge key="s">{f.severity}</Badge>, f.explanation, <span key="e"><div className="m">{f.supporting_metrics}</div><Evidence ids={f.supporting_tx_ids} all={d.transactions} /></span>, <StatusSelect key="r" url={`${url}/risks`} value={f.review_status} options={["open", "acknowledged", "dismissed"]} extra={{ flagId: f.flag_id }} />])} /></Panel>
  </>;
}
