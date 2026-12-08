import type { FundingPosition, Metric, Statement, StatementChecks, Transaction } from "@/types";
import { dailySeries } from "@/lib/reconciliation/reconcile";
import { effectiveCategory } from "@/lib/transactions/classify";
import { REVENUE_KEYS, countsAsRevenue, type CategoryKey } from "@/lib/transactions/categories";
import { r2, sum } from "@/lib/money";
import { SETTINGS } from "./config";

export interface DealData { statements: Statement[]; transactions: Transaction[]; checks: StatementChecks[]; positions: FundingPosition[] }

export function underwrite({ statements, transactions, checks, positions }: DealData) {
  const cat = new Map(transactions.map((t) => [t.tx_id, effectiveCategory(t)]));
  const pick = (f: (t: Transaction, c: CategoryKey) => boolean) => transactions.filter((t) => f(t, cat.get(t.tx_id)!));
  const total = (l: Transaction[]) => sum(l.map((t) => Math.abs(t.amount)));
  const months = [...new Set(statements.map((s) => s.period_end.slice(0, 7)).filter(Boolean))].sort();
  const n = months.length;
  const per = (v: number) => (n ? r2(v / n) : null);

  const deposits = pick((t) => t.amount > 0);
  // B2 rule (inferred from its screens): every credit counts as revenue unless it is classified as a transfer, loan or advance, refund, return or owner money.
  // Credits nobody has classified yet therefore count, and are listed separately as needing review.
  const revenue = pick((t, c) => t.amount > 0 && countsAsRevenue(c));
  const withdrawals = pick((t) => t.amount < 0);
  const debt = pick((t, c) => t.amount < 0 && (c === "funding_payment" || c === "loan_repayment"));
  const operating = pick((t, c) => t.amount < 0 && !["transfer", "funding_payment", "loan_repayment", "excluded"].includes(c));
  const expenses = [...operating.filter((t) => cat.get(t.tx_id) !== "unclassified"), ...debt];

  // combined balance across accounts, only for days every account has a statement for
  const accounts = [...new Set(statements.map((s) => s.account_id))];
  const byDay = new Map<string, Map<string, number>>();
  for (const s of statements) {
    const rows = transactions.filter((t) => t.statement_id === s.statement_id);
    for (const d of dailySeries(s, rows, checks.find((c) => c.statement_id === s.statement_id))) {
      if (!byDay.has(d.date)) byDay.set(d.date, new Map());
      byDay.get(d.date)!.set(s.account_id, d.balance);
    }
  }
  const balances = [...byDay.entries()].filter(([, m]) => m.size === accounts.length).map(([date, m]) => ({ date, balance: sum([...m.values()]) })).sort((a, b) => a.date.localeCompare(b.date));
  const days = balances.length;
  const adb = days ? r2(balances.reduce((a, d) => a + d.balance, 0) / days) : null;
  const periodDays = byDay.size;

  // positions: rejected ones are ignored; confirmed + payments the user classified as debt count
  const confirmed = positions.filter((p) => p.verification_status === "confirmed");
  const confirmedIds = new Set(confirmed.flatMap((p) => p.supporting_tx_ids));
  const rejectedIds = new Set(positions.filter((p) => p.verification_status === "rejected").flatMap((p) => p.supporting_tx_ids));
  const obligationTxs = transactions.filter((t) => confirmedIds.has(t.tx_id) || (debt.includes(t) && !rejectedIds.has(t.tx_id)));
  const counted = new Set(obligationTxs.map((t) => t.tx_id));
  const obligations = per(total(obligationTxs));
  // an unverified position stays visible for the share of its payments not already counted
  const pending = positions.filter((p) => (p.verification_status === "unverified" || p.verification_status === "suspected") && p.supporting_tx_ids.some((id) => !counted.has(id)));
  const pendingMonthly = sum(pending.map((p) => r2(p.est_monthly_repayment * (p.supporting_tx_ids.filter((id) => !counted.has(id)).length / p.supporting_tx_ids.length))));

  // payments of unverified positions are potential funding, never ordinary operating expense
  const unverifiedIds = new Set(positions.filter((p) => p.verification_status === "unverified" || p.verification_status === "suspected").flatMap((p) => p.supporting_tx_ids));
  const confirmedDebt = obligationTxs;
  const potential = operating.filter((t) => unverifiedIds.has(t.tx_id) && !counted.has(t.tx_id));
  const potentialIds = new Set(potential.map((t) => t.tx_id));
  const unresolved = operating.filter((t) => cat.get(t.tx_id) === "unclassified" && !counted.has(t.tx_id) && !potentialIds.has(t.tx_id));
  const unresolvedIds = new Set(unresolved.map((t) => t.tx_id));
  const cardPayments = operating.filter((t) => cat.get(t.tx_id) === "credit_card" && !counted.has(t.tx_id) && !potentialIds.has(t.tx_id));
  const cardIds = new Set(cardPayments.map((t) => t.tx_id));
  // each debit lands in exactly one bucket, so nothing is counted twice
  const ordinary = operating.filter((t) => !counted.has(t.tx_id) && !potentialIds.has(t.tx_id) && !unresolvedIds.has(t.tx_id) && !cardIds.has(t.tx_id));
  const unresolvedCredits = pick((t, c) => t.amount > 0 && c === "unclassified");

  const monthly = months.map((month) => {
    const ids = new Set(statements.filter((s) => s.period_end.startsWith(month)).map((s) => s.statement_id));
    const inM = (l: Transaction[]) => l.filter((t) => ids.has(t.statement_id));
    return { month, deposits: total(inM(deposits)), revenue: total(inM(revenue)), expenses: total(inM(expenses)), operating: total(inM(ordinary)), cards: total(inM(cardPayments)), debt: total(inM(confirmedDebt)), potential: total(inM(potential)), unresolved: total(inM(unresolved)), net: r2(total(inM(revenue)) - total(inM(expenses))) };
  });
  const first = monthly[0], last = monthly[monthly.length - 1];
  const trend = n >= 2 && first.revenue > 0 ? r2(((last.revenue - first.revenue) / first.revenue) * 100) : null;
  const gap = n >= 2 && months.some((m, i) => i && (+m.slice(0, 4) * 12 + +m.slice(5)) - (+months[i - 1].slice(0, 4) * 12 + +months[i - 1].slice(5)) > 1);

  const depByDay = new Map<string, number>();
  for (const t of revenue) depByDay.set(t.date, (depByDay.get(t.date) ?? 0) + t.amount);
  const vals = [...depByDay.values()];
  const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const cv = vals.length > 1 && mean ? r2(Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length) / mean) : null;
  const weekdays = [...byDay.keys()].filter((d) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return w > 0 && w < 6; }).length;

  const trueRevenue = per(total(revenue));
  const monthlyExpenses = per(total(expenses));
  const net = trueRevenue === null ? null : r2(trueRevenue - monthlyExpenses!);
  const beforeDebt = trueRevenue === null ? null : r2(trueRevenue - (per(total(ordinary) + total(cardPayments) + total(potential.filter((t) => cat.get(t.tx_id) !== "unclassified"))) ?? 0));
  // inferred: what is left after every existing obligation, never below zero; not B2's proprietary formula
  const capacity = net === null ? null : Math.max(0, net);
  const bal = balances.map((d) => d.balance);
  const burden = trueRevenue && obligations !== null ? r2((obligations / trueRevenue) * 100) : null;
  const nsf = pick((_, c) => c === "nsf"), od = pick((_, c) => c === "overdraft");
  const ids = (l: Transaction[]) => l.map((t) => t.tx_id);
  const basis = `Total ÷ ${n} statement month(s)`;
  const m = (name: string, label: string, value: number | null, unit: Metric["unit"], method: string, src: Transaction[] = []): Metric => ({ name, label, value, unit, method, source_tx_ids: ids(src) });

  const metrics: Metric[] = [
    m("avg_monthly_deposits", "Average monthly deposits", per(total(deposits)), "money", `All credits. ${basis}.`, deposits),
    m("true_monthly_revenue", "True monthly revenue", trueRevenue, "money", `All credits except transfers, loan or advance proceeds, refunds, returns and owner money. Unclassified credits are NOT counted until someone classifies them. ${basis}.`, revenue),
    m("monthly_expenses", "Monthly expenses", monthlyExpenses, "money", `All debits except transfers, excluded and unclassified ones. ${basis}.`, expenses),
    m("operating_expenses", "Operating expenses", per(total(ordinary)), "money", `Classified debits excluding debt, card payments, potential funding, unclassified and transfers. ${basis}.`, ordinary),
    m("debt_payments", "Debt payments", per(total(confirmedDebt)), "money", `Classified funding and loan repayments and confirmed positions. ${basis}.`, confirmedDebt),
    m("potential_funding_payments", "Potential funding payments (unverified)", per(total(potential)), "money", `Actual debits of unverified detected positions. Needs review. ${basis}.`, potential),
    m("unresolved_debits", "Unclassified debits (needs review)", per(total(unresolved)), "money", `Unclassified debits outside detected positions. ${basis}.`, unresolved),
    m("unresolved_credits", "Unclassified credits (not counted, needs review)", per(total(unresolvedCredits)), "money", `Credits nobody has classified yet. Not included in true revenue. ${basis}.`, unresolvedCredits),
    m("credit_card_payments", "Credit card payments", per(total(cardPayments)), "money", `Payments to card issuers. Counted once here, never also as operating expense or debt. ${basis}.`, cardPayments),
    m("net_monthly_cash_flow", "Net monthly cash flow", net, "money", "True monthly revenue − monthly expenses.", [...revenue, ...expenses]),
    m("average_daily_balance", "Average daily balance", adb, "money", `Mean end-of-day balance over ${days} calendar days, last balance carried forward; summed across ${accounts.length} account(s).`),
    m("lowest_daily_balance", "Lowest daily balance", bal.length ? r2(Math.min(...bal)) : null, "money", "Smallest combined end-of-day balance in the period."),
    m("highest_daily_balance", "Highest daily balance", bal.length ? r2(Math.max(...bal)) : null, "money", "Largest combined end-of-day balance in the period."),
    m("cash_flow_before_debt", "Cash flow before existing debt", beforeDebt, "money", `True revenue − all non-transfer debits except confirmed debt payments. ${basis}.`),
    m("avg_daily_deposits", "Average daily deposits", periodDays ? r2(total(deposits) / periodDays) : null, "money", `All credits ÷ ${periodDays} calendar days.`, deposits),
    m("avg_daily_withdrawals", "Average daily withdrawals", periodDays ? r2(total(withdrawals) / periodDays) : null, "money", `All debits ÷ ${periodDays} calendar days.`, withdrawals),
    m("monthly_debt_obligations", "Existing monthly debt obligations", obligations, "money", `Debits classified as funding or loan repayments, plus confirmed positions (rejected excluded). ${basis}.`, obligationTxs),
    m("unverified_obligations", "Unverified possible obligations", pendingMonthly, "money", "Estimated monthly payments of detected positions not yet confirmed. Not included in obligations.", transactions.filter((t) => !counted.has(t.tx_id) && pending.some((p) => p.supporting_tx_ids.includes(t.tx_id)))),
    m("repayment_capacity", "Estimated repayment capacity", capacity, "money", "INFERRED, not B2's formula: net monthly cash flow after every existing obligation, floored at $0. Differs from net cash flow whenever net is negative. Not an approval amount."),
    m("negative_balance_days", "Negative balance days", days ? balances.filter((d) => d.balance < 0).length : null, "count", "Calendar days with combined end-of-day balance below $0."),
    m("low_balance_days", "Low balance days", days ? balances.filter((d) => d.balance < SETTINGS.lowBalanceThreshold).length : null, "count", `Calendar days below $${SETTINGS.lowBalanceThreshold} (app setting).`),
    m("nsf_count", "NSF count", nsf.length, "count", "Transactions classified NSF fees.", nsf),
    m("overdraft_count", "Overdraft count", od.length, "count", "Transactions classified Overdraft fees.", od),
    m("revenue_trend_pct", "Revenue trend", trend, "percent", n < 2 ? "Needs at least two statement months." : `Change in true revenue from ${first.month} to ${last.month}${gap ? " (months are not consecutive)" : ""}.`, revenue),
    m("deposit_day_coverage", "Deposit day coverage", weekdays ? r2(Math.min(1, depByDay.size / weekdays) * 100) : null, "percent", `Days with a revenue deposit (${depByDay.size}) ÷ weekdays in period (${weekdays}).`, revenue),
    m("deposit_variability", "Deposit variability", cv, "ratio", "Coefficient of variation of daily revenue deposit totals (lower is steadier).", revenue),
    m("funding_burden_pct", "Existing funding burden", burden, "percent", "Monthly debt obligations ÷ true monthly revenue.", obligationTxs),
  ];
  const get = (name: string) => metrics.find((x) => x.name === name)!.value;
  const endMonth = new Map(statements.map((s) => [s.statement_id, s.period_end.slice(0, 7)]));
  const monthOf = new Map(transactions.map((t) => [t.tx_id, endMonth.get(t.statement_id) ?? ""]));
  return { monthOf, metrics, get, months, monthly, balances, revenue, deposits, categories: cat, nonConsecutive: !!gap,
    partialMonths: statements.filter((s) => s.period_start && (Date.parse(s.period_end) - Date.parse(s.period_start)) / 864e5 < 26).map((s) => s.statement_id) };
}
export type Underwriting = ReturnType<typeof underwrite>;
