import type { RiskFlag } from "@/types";
import type { DealData, Underwriting } from "@/lib/underwriting/metrics";
import { SETTINGS } from "@/lib/underwriting/config";
import { reconcile } from "@/lib/reconciliation/reconcile";
import { stableId } from "@/lib/ids";
import { fmt, sum } from "@/lib/money";

export function detectRisks(dealId: string, data: DealData, u: Underwriting, now = new Date().toISOString()): RiskFlag[] {
  const out: RiskFlag[] = [];
  const add = (category: string, severity: RiskFlag["severity"], explanation: string, txs: string[] = [], evidence = "") =>
    out.push({ flag_id: stableId("RSK", dealId, category), deal_id: dealId, category, severity, explanation, supporting_tx_ids: txs, supporting_metrics: evidence, review_status: "open", reviewed_by: "", reviewed_at: "", created_at: now });
  if (!data.transactions.length) return out;
  const n = u.months.length || 1;
  const src = (name: string) => u.metrics.find((m) => m.name === name)!.source_tx_ids;

  const failed = data.statements.filter((s) => reconcile(s, data.transactions.filter((t) => t.statement_id === s.statement_id), data.checks.find((c) => c.statement_id === s.statement_id)).status !== "PASS");
  if (failed.length) add("Reconciliation not passed", "high", `${failed.length} statement(s) do not reconcile; metrics may be unreliable.`, [], failed.map((s) => s.statement_id).join(", "));

  const trend = u.get("revenue_trend_pct");
  if (trend !== null && trend <= -SETTINGS.revenueDeclinePct) add("Declining revenue", trend <= -2 * SETTINGS.revenueDeclinePct ? "high" : "medium", `True revenue fell ${Math.abs(trend)}% across the statement months.`, [], u.monthly.map((m) => `${m.month}: ${fmt(m.revenue)}`).join("; "));
  const negative = u.monthly.filter((m) => m.net < 0);
  if (negative.length) add("Negative cash flow", (u.get("net_monthly_cash_flow") ?? 0) < 0 ? "high" : "medium", `Expenses exceeded true revenue in ${negative.length} of ${n} month(s).`, [], negative.map((m) => `${m.month}: ${fmt(m.net)}`).join("; "));
  const nsf = u.get("nsf_count")!, od = u.get("overdraft_count")!;
  if (nsf) add("NSF activity", nsf / n >= SETTINGS.nsfPerMonth ? "high" : "medium", `${nsf} NSF fee(s) in ${n} month(s).`, src("nsf_count"));
  if (od) add("Overdrafts", od / n >= SETTINGS.nsfPerMonth ? "high" : "medium", `${od} overdraft fee(s) in ${n} month(s).`, src("overdraft_count"));
  const neg = u.get("negative_balance_days") ?? 0, low = u.get("low_balance_days") ?? 0;
  if (neg) add("Negative balances", "high", `${neg} day(s) ended below zero.`);
  if (low) add("Low balances", low / n >= 5 ? "medium" : "low", `${low} day(s) ended below ${fmt(SETTINGS.lowBalanceThreshold)}.`);
  const burden = u.get("funding_burden_pct");
  if (burden !== null && burden >= SETTINGS.burdenMedium * 100) add("Heavy existing debt", burden >= SETTINGS.burdenHigh * 100 ? "high" : "medium", `Debt payments are ${burden}% of true revenue.`, src("monthly_debt_obligations"));
  const cap = u.get("repayment_capacity");
  if (cap !== null && cap <= 0) add("No repayment capacity", "high", `Estimated monthly repayment capacity is ${fmt(cap)}.`);
  const pending = u.get("unverified_obligations")!;
  if (pending > 0) add("Unverified obligations", "medium", `Possible recurring obligations of about ${fmt(pending)}/month await verification.`, src("unverified_obligations"));

  const amounts = u.deposits.map((t) => t.amount).sort((a, b) => a - b);
  const med = amounts[amounts.length >> 1] ?? 0;
  const unusual = u.deposits.filter((t) => amounts.length >= 5 && t.amount > med * SETTINGS.unusualDepositMultiple);
  if (unusual.length) add("Unusual deposits", "low", `${unusual.length} deposit(s) exceed ${SETTINGS.unusualDepositMultiple}× the median deposit (${fmt(med)}).`, unusual.map((t) => t.tx_id), unusual.map((t) => fmt(t.amount)).join(", "));
  const bySource = new Map<string, number[]>();
  for (const t of u.revenue) { const k = t.description.toUpperCase().replace(/\d+/g, "").trim(); bySource.set(k, [...(bySource.get(k) ?? []), t.amount]); }
  const totalRev = sum(u.revenue.map((t) => t.amount));
  for (const [k, v] of bySource) if (totalRev && sum(v) / totalRev >= SETTINGS.concentrationShare) { add("Revenue concentration", "low", `${Math.round((sum(v) / totalRev) * 100)}% of true revenue comes from "${k}". Card processor settlements may be expected.`, u.revenue.filter((t) => t.description.toUpperCase().includes(k)).map((t) => t.tx_id)); break; }
  const cv = u.get("deposit_variability");
  if (cv !== null && cv >= SETTINGS.depositCvHigh) add("Inconsistent deposits", "medium", `Daily deposit variability is ${cv}.`, src("deposit_variability"));
  const suspect = u.revenue.filter((t) => /\bLOAN\b|ADVANCE|FUNDING|CAPITAL|LENDING|\bSBA\b/i.test(t.description));
  if (suspect.length) add("Possible loan proceeds in revenue", "high", `${suspect.length} revenue credit(s) have lender-like descriptions.`, suspect.map((t) => t.tx_id));
  return out;
}
