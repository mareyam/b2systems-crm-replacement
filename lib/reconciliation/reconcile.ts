import type { Statement, StatementChecks, Transaction } from "@/types";
import { eachDay, r2, same, sum } from "@/lib/money";

export type Result = "pass" | "fail" | "unavailable";

/** End-of-day balance for every posting day, rolled forward from the opening balance. */
export function endOfDay(opening: number, txs: Transaction[]): Record<string, number> {
  const by: Record<string, number[]> = {};
  for (const t of txs) (by[t.date] ??= []).push(t.amount);
  let bal = opening; const out: Record<string, number> = {};
  for (const d of Object.keys(by).sort()) out[d] = bal = sum([bal, ...by[d]]);
  return out;
}

/** Calendar-day balances for the whole period; the last known balance is carried forward. */
export function dailySeries(s: Statement, txs: Transaction[], checks?: StatementChecks) {
  if (s.opening_balance === null || !s.period_start || !s.period_end) return [];
  const known = checks && Object.keys(checks.daily_balances).length ? checks.daily_balances : endOfDay(s.opening_balance, txs);
  let bal = s.opening_balance;
  return eachDay(s.period_start, s.period_end).map((date) => { if (date in known) bal = known[date]; return { date, balance: bal }; });
}

export function findDuplicates(txs: Transaction[]) {
  const g = new Map<string, Transaction[]>();
  for (const t of txs) {
    const k = `${t.date}|${t.description}|${t.amount.toFixed(2)}|${t.check_number}`;
    g.set(k, [...(g.get(k) ?? []), t]);
  }
  return [...g.values()].filter((v) => v.length > 1);
}

export function reconcile(s: Statement, txs: Transaction[], checks?: StatementChecks) {
  const credits = txs.filter((t) => t.amount > 0), debits = txs.filter((t) => t.amount < 0);
  const totalCredits = sum(credits.map((t) => t.amount));
  const totalDebits = sum(debits.map((t) => -t.amount));
  const haveBalances = s.opening_balance !== null && s.closing_balance !== null;
  const calculatedClosing = s.opening_balance === null ? null : sum([s.opening_balance, totalCredits, -totalDebits]);
  const difference = haveBalances ? r2(calculatedClosing! - s.closing_balance!) : null;
  const balance: Result = !haveBalances ? "unavailable" : same(difference!, 0) ? "pass" : "fail";
  const netChange = haveBalances ? r2(s.closing_balance! - s.opening_balance!) : null;

  const expectedCount = checks?.summary_tx_count ?? s.tx_count;
  const count: Result = expectedCount === null ? "unavailable" : expectedCount === txs.length ? "pass" : "fail";

  const sections = (checks?.sections ?? []).map((x) => {
    const rows = txs.filter((t) => x.sections.includes(t.pdf_section));
    const amount = sum(rows.map((t) => Math.abs(t.amount)));
    const ok = (x.count === null || x.count === rows.length) && (x.amount === null || same(x.amount, amount));
    return { ...x, extractedCount: rows.length, extractedAmount: amount, result: (ok ? "pass" : "fail") as Result };
  });
  const sectionResult: Result = !sections.length ? "unavailable" : sections.every((x) => x.result === "pass") ? "pass" : "fail";

  const eod = s.opening_balance === null ? {} : endOfDay(s.opening_balance, txs);
  const stated = checks?.daily_balances ?? {};
  // running balances captured per row act as a second source when there is no daily table
  const fromRows: Record<string, number> = {};
  if (!Object.keys(stated).length) {
    const by: Record<string, Transaction[]> = {};
    for (const t of txs) (by[t.date] ??= []).push(t);
    for (const [d, list] of Object.entries(by)) { const last = list[list.length - 1]; if (last.running_balance !== null) fromRows[d] = last.running_balance; }
  }
  const reference = Object.keys(stated).length ? stated : fromRows;
  const days = Object.keys(reference).sort().map((date) => ({ date, statement: reference[date], calculated: eod[date] as number | undefined, ok: eod[date] !== undefined && same(eod[date], reference[date]) }));
  const unlisted = Object.keys(stated).length ? Object.keys(eod).filter((d) => !(d in stated)).sort() : [];
  const daily: Result = !days.length ? "unavailable" : days.every((d) => d.ok) && !unlisted.length ? "pass" : "fail";

  const duplicates = findDuplicates(txs);
  const byCheck = new Map<string, Transaction[]>();
  for (const t of txs) if (t.check_number) byCheck.set(t.check_number, [...(byCheck.get(t.check_number) ?? []), t]);
  const reusedChecks = [...byCheck.entries()].filter(([, v]) => v.length > 1).map(([number, v]) => ({ number, amounts: v.map((t) => Math.abs(t.amount)) }));
  const nums = [...byCheck.keys()].map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  const checkGaps: number[] = [];
  if (nums.length) for (let i = nums[0]; i <= nums[nums.length - 1] && checkGaps.length < 200; i++) if (!byCheck.has(String(i))) checkGaps.push(i);

  const series = dailySeries(s, txs, checks);
  const averageDailyBalance = series.length ? r2(series.reduce((a, d) => a + d.balance, 0) / series.length) : null;
  const bankAverage = checks?.bank_average_balance ?? null;
  const outOfPeriod = txs.filter((t) => s.period_start && (t.date < s.period_start || t.date > s.period_end));

  const results = [balance, count, sectionResult, daily];
  const failed = results.includes("fail") || duplicates.length > 0 || outOfPeriod.length > 0;
  const status: "PASS" | "FAIL" | "REVIEW" = failed ? "FAIL" : balance === "pass" ? "PASS" : "REVIEW";
  return {
    status, txCount: txs.length, creditCount: credits.length, debitCount: debits.length, totalCredits, totalDebits,
    calculatedClosing, difference, netChange, balance, count, expectedCount, sections, sectionResult, days, daily, unlisted,
    duplicates, reusedChecks, checkNumbers: nums, checkGaps, averageDailyBalance, adbDays: series.length, bankAverage,
    outOfPeriod, daysMatched: `${days.filter((d) => d.ok).length} of ${days.length}`,
  };
}
export type Reconciliation = ReturnType<typeof reconcile>;
