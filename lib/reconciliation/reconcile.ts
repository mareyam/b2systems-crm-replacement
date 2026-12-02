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
    if (t.amount === 0) continue; // $0.00 lines move no money, so repeats are not duplicates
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
    // a summary line that names its PDF sections is checked against those rows. One that does not (the common case) is checked
    // against the statement's own totals by its label, and anything we cannot place is left unverified instead of failed.
    if (x.sections.length) {
      const rows = txs.filter((t) => x.sections.includes(t.pdf_section));
      const amount = sum(rows.map((t) => Math.abs(t.amount)));
      const ok = (x.count === null || x.count === rows.length) && (x.amount === null || same(x.amount, amount));
      return { ...x, extractedCount: rows.length, extractedAmount: amount, result: (ok ? "pass" : "fail") as Result };
    }
    const label = x.label.toLowerCase();
    const against = /opening|previous|beginning/.test(label) ? { n: null, v: s.opening_balance } : /closing|ending/.test(label) ? { n: null, v: s.closing_balance }
      : /deposit|credit/.test(label) ? { n: credits.length, v: totalCredits } : /withdraw|debit/.test(label) ? { n: debits.length, v: totalDebits } : null;
    if (!against || x.amount === null || against.v === null) return { ...x, extractedCount: 0, extractedAmount: 0, result: "unavailable" as Result };
    const ok = same(Math.abs(x.amount), Math.abs(against.v)) && (x.count === null || against.n === null || x.count === against.n);
    return { ...x, extractedCount: against.n ?? 0, extractedAmount: Math.abs(against.v), result: (ok ? "pass" : "fail") as Result };
  });
  const checked = sections.filter((x) => x.result !== "unavailable");
  const sectionResult: Result = !checked.length ? "unavailable" : checked.every((x) => x.result === "pass") ? "pass" : "fail";

  const eod = s.opening_balance === null ? {} : endOfDay(s.opening_balance, txs);
  const stated = checks?.daily_balances ?? {};
  // running balances captured per row act as a second source when there is no daily table
  const fromRows: Record<string, number> = {};
  if (!Object.keys(stated).length) {
    const by: Record<string, Transaction[]> = {};
    for (const t of txs) (by[t.date] ??= []).push(t);
    // statements list rows oldest-first or newest-first; a day ends on its last row in the first case and its first row in the second
    const newestFirst = txs.length > 1 && txs[0].date > txs[txs.length - 1].date;
    for (const [d, list] of Object.entries(by)) {
      // rows on one date have no reliable order, so prefer the row whose balance is the day's calculated close; otherwise go by the listing order
      const match = list.find((t) => t.running_balance !== null && eod[d] !== undefined && same(t.running_balance, eod[d]));
      const end = match ?? (newestFirst ? list[0] : list[list.length - 1]);
      if (end.running_balance !== null) fromRows[d] = end.running_balance;
    }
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
  // identical rows on one day can be genuine (the totals still balance), so they ask for a review instead of failing the statement
  const failed = results.includes("fail") || outOfPeriod.length > 0;
  const status: "PASS" | "FAIL" | "REVIEW" = failed ? "FAIL" : balance === "pass" && !duplicates.length ? "PASS" : "REVIEW";
  return {
    status, txCount: txs.length, creditCount: credits.length, debitCount: debits.length, totalCredits, totalDebits,
    calculatedClosing, difference, netChange, balance, count, expectedCount, sections, sectionResult, days, daily, unlisted,
    duplicates, reusedChecks, checkNumbers: nums, checkGaps, averageDailyBalance, adbDays: series.length, bankAverage,
    outOfPeriod, daysMatched: `${days.filter((d) => d.ok).length} of ${days.length}`,
  };
}
export type Reconciliation = ReturnType<typeof reconcile>;
