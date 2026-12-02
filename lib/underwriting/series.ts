import type { Statement, StatementChecks, Transaction } from "@/types";
import { dailySeries } from "@/lib/reconciliation/reconcile";
import { effectiveCategory } from "@/lib/transactions/classify";
import { countsAsRevenue } from "@/lib/transactions/categories";

export interface Point { key: string; label: string; title: string; revenue: number; expenses: number; balance: number | null }
export interface ChartSeries { daily: Point[]; weekly: Point[]; monthly: Point[] }
const DAY = 864e5, ms = (d: string) => Date.parse(d + "T00:00:00Z"), iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const fmtD = (d: string, o: Intl.DateTimeFormatOptions) => new Date(ms(d)).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Daily, weekly (Mon–Sun) and monthly revenue, expenses and balance for one or more statements. Revenue and expenses follow the same rules as the metrics. */
export function buildChartSeries(statements: Statement[], transactions: Transaction[], checks: StatementChecks[]): ChartSeries {
  const cat = new Map(transactions.map((t) => [t.tx_id, effectiveCategory(t)]));
  const accounts = [...new Set(statements.map((s) => s.account_id))];
  const bal = new Map<string, Map<string, number>>(), rev = new Map<string, number>(), exp = new Map<string, number>();
  for (const s of statements) for (const d of dailySeries(s, transactions.filter((t) => t.statement_id === s.statement_id), checks.find((c) => c.statement_id === s.statement_id))) {
    if (!bal.has(d.date)) bal.set(d.date, new Map()); bal.get(d.date)!.set(s.account_id, d.balance);
  }
  for (const t of transactions) {
    const c = cat.get(t.tx_id)!;
    if (t.amount > 0 && countsAsRevenue(c)) rev.set(t.date, (rev.get(t.date) ?? 0) + t.amount);
    if (t.amount < 0 && c !== "transfer") exp.set(t.date, (exp.get(t.date) ?? 0) - t.amount);
  }
  const dates = [...bal.keys()].sort();
  if (!dates.length) return { daily: [], weekly: [], monthly: [] };
  const days = dates.map((d) => ({ date: d, revenue: rev.get(d) ?? 0, expenses: exp.get(d) ?? 0, balance: bal.get(d)!.size === accounts.length ? [...bal.get(d)!.values()].reduce((a, b) => a + b, 0) : null }));
  const group = (keyOf: (d: string) => string, label: (a: string, b: string) => string, title: (a: string, b: string) => string): Point[] => {
    const g = new Map<string, typeof days>();
    for (const d of days) g.set(keyOf(d.date), [...(g.get(keyOf(d.date)) ?? []), d]);
    return [...g.entries()].map(([key, list]) => { const b = list.map((x) => x.balance).filter((x): x is number => x !== null);
      return { key, label: label(list[0].date, list[list.length - 1].date), title: title(list[0].date, list[list.length - 1].date), revenue: r2(list.reduce((a, x) => a + x.revenue, 0)), expenses: r2(list.reduce((a, x) => a + x.expenses, 0)), balance: b.length ? r2(b.reduce((x, y) => x + y, 0) / b.length) : null }; });
  };
  const monday = (d: string) => iso(ms(d) - ((new Date(ms(d)).getUTCDay() + 6) % 7) * DAY);
  return {
    daily: days.map((d) => ({ key: d.date, label: fmtD(d.date, { month: "short", day: "numeric" }), title: fmtD(d.date, { month: "short", day: "numeric", year: "numeric" }), revenue: r2(d.revenue), expenses: r2(d.expenses), balance: d.balance === null ? null : r2(d.balance) })),
    weekly: group(monday, (a, b) => `${fmtD(a, { month: "short", day: "numeric" })}–${fmtD(b, { month: "short" }) === fmtD(a, { month: "short" }) ? fmtD(b, { day: "numeric" }) : fmtD(b, { month: "short", day: "numeric" })}`, (a, b) => `${fmtD(a, { month: "short", day: "numeric" })} – ${fmtD(b, { month: "short", day: "numeric", year: "numeric" })}`),
    monthly: group((d) => d.slice(0, 7), (a) => fmtD(a, { month: "long", year: "numeric" }), (a) => fmtD(a, { month: "long", year: "numeric" })),
  };
}
