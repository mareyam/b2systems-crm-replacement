import Link from "next/link";
import type { loadDeal } from "@/lib/server/deals";
import { underwrite } from "@/lib/underwriting/metrics";
import { dailySeries } from "@/lib/reconciliation/reconcile";
import { effectiveCategory } from "@/lib/transactions/classify";
import { REVENUE_KEYS } from "@/lib/transactions/categories";
import { fmt, fmtDate } from "@/lib/money";
import type { Metric } from "@/types";

type Deal = Awaited<ReturnType<typeof loadDeal>>;
const DAY = 864e5, t = (d: string) => Date.parse(d + "T00:00:00Z"), iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const short = (d: string) => new Date(t(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const k = (n: number) => (n >= 1000 ? `$${Math.round(n / 100) / 10}K`.replace(".0K", "K") : `$${Math.round(n)}`);
const show = (m?: Metric) => (!m || m.value === null ? "Not available" : m.unit === "money" ? fmt(m.value) : m.unit === "percent" ? `${m.value}%` : String(m.value));

/** Statement Overview: signals, coverage, snapshot, weekly chart and table, balance check and every calculated value. All from this statement's own transactions. */
export function StatementOverview({ d, stmt, base }: { d: Deal; stmt: string; base: string }) {
  const row = d.recon.find((r) => r.statement.statement_id === stmt)!;
  const s = row.statement, r = row.result, txs = d.transactions.filter((x) => x.statement_id === stmt);
  const u = underwrite({ statements: [s], transactions: txs, checks: row.checks ? [row.checks] : [], positions: [] });
  const m = (n: string) => u.metrics.find((x) => x.name === n);
  const series = dailySeries(s, txs, row.checks), cat = new Map(txs.map((x) => [x.tx_id, effectiveCategory(x)]));
  const pass = r.status === "PASS";

  // weekly buckets (Monday to Sunday) clipped to the statement period
  const weeks: { from: string; to: string; revenue: number; expenses: number; avg: number | null }[] = [];
  if (s.period_start && s.period_end) {
    const start = t(s.period_start), end = t(s.period_end);
    const dow = (new Date(start).getUTCDay() + 6) % 7; // Monday = 0
    for (let w = start - dow * DAY; w <= end; w += 7 * DAY) {
      const from = iso(Math.max(w, start)), to = iso(Math.min(w + 6 * DAY, end));
      const inW = txs.filter((x) => x.date >= from && x.date <= to), bal = series.filter((x) => x.date >= from && x.date <= to).map((x) => x.balance);
      weeks.push({ from, to, revenue: inW.filter((x) => x.amount > 0 && REVENUE_KEYS.includes(cat.get(x.tx_id)!)).reduce((a, x) => a + x.amount, 0), expenses: inW.filter((x) => x.amount < 0 && cat.get(x.tx_id) !== "transfer").reduce((a, x) => a - x.amount, 0), avg: bal.length ? bal.reduce((a, b) => a + b, 0) / bal.length : null });
    }
  }
  const maxV = Math.max(1, ...weeks.flatMap((w) => [w.revenue, w.expenses, w.avg ?? 0])), top = Math.ceil(maxV / 5000) * 5000 || 5000, ticks = Array.from({ length: Math.min(8, top / 5000 + 1) }, (_, i) => Math.round((top / (Math.min(8, top / 5000 + 1) - 1 || 1)) * i));
  const W = 780, H = 250, L = 52, gw = (W - L - 10) / Math.max(1, weeks.length), y = (v: number) => 14 + (1 - v / top) * (H - 14);
  const line = weeks.filter((w) => w.avg !== null).map((w, i) => `${L + weeks.indexOf(w) * gw + gw / 2},${y(w.avg!)}`).join(" ");

  const flagged = txs.filter((x) => x.review_flag).length, warnings = row.checks?.extraction_warnings ?? [];
  const signals: { title: string; detail: string; tag: string }[] = [];
  if (!pass) signals.push({ title: "Reconciliation", detail: `This statement does not fully reconcile (${r.status}). ${r.sectionResult === "fail" ? "The statement's own section totals do not match the extracted rows." : ""}`.trim(), tag: "Affects metrics" });
  if (flagged) signals.push({ title: "Transactions need review", detail: `${flagged} transaction${flagged === 1 ? "" : "s"} were read with low confidence or need a classification check.`, tag: "Review" });
  if (warnings.length) signals.push({ title: "Extraction warnings", detail: warnings[0] + (warnings.length > 1 ? ` (+${warnings.length - 1} more)` : ""), tag: "Review" });
  if ((m("negative_balance_days")?.value ?? 0) > 0) signals.push({ title: "Negative balance days", detail: `${m("negative_balance_days")!.value} day(s) ended below $0.`, tag: "Risk" });
  if ((m("nsf_count")?.value ?? 0) > 0) signals.push({ title: "NSF activity", detail: `${m("nsf_count")!.value} NSF fee(s) on this statement.`, tag: "Risk" });
  const credits = txs.filter((x) => x.amount > 0).length;

  return <div className="so">
    {signals.length > 0 && <div className="so-att"><div className="so-ah"><i>!</i><div><b>Needs attention</b><span>Statement-specific signals appear first.</span></div><em>{signals.length} result{signals.length === 1 ? "" : "s"}</em></div>
      {signals.map((x) => <div className="so-sig" key={x.title}><i>!</i><div><b>{x.title}</b><span>{x.detail}</span></div><em>{x.tag}</em></div>)}</div>}
    <div className="so-box"><div className="so-t"><b>Analysis coverage</b><span>What was included in these calculated values.</span></div>
      <div className="so-3"><div><small>STATEMENT PERIOD</small><b>{fmtDate(s.period_start)} – {fmtDate(s.period_end)}</b></div><div><small>SOURCES</small><b>1 statement</b></div><div><small>RECONCILIATION</small><b className={pass ? "gt" : "wt"}>{pass ? "All reconciled" : r.status === "FAIL" ? "Not reconciled" : r.status}</b></div></div></div>
    <div className="so-box"><div className="so-t"><b>Financial snapshot</b><span>Core performance and account-health metrics for this statement.</span></div>
      <div className="so-3"><div><small><i className="b" />TRUE REVENUE</small><b className="big">{show(m("true_monthly_revenue"))}</b><span>Revenue after exclusions</span></div><div><small><i className="y" />EXPENSES</small><b className="big">{show(m("monthly_expenses"))}</b><span>Statement debits</span></div><div><small><i className="g" />AVG. DAILY BALANCE</small><b className="big">{show(m("average_daily_balance"))}</b><span>1 contributing statement</span></div></div>
      <div className="so-4"><div><small>DEPOSITS</small><b>{credits}</b></div><div><small>NEGATIVE DAYS</small><b>{m("negative_balance_days")?.value ?? "—"}</b></div><div><small>NSF EVENTS</small><b>{m("nsf_count")?.value ?? "—"}</b></div><div><small>LOW-BALANCE DAYS</small><b>{m("low_balance_days")?.value ?? "—"}</b></div></div>
      <Link className="so-all" href={`/underwriting?deal=${encodeURIComponent(d.deal.deal_id)}`}>View all metrics ›</Link></div>
    <div className="so-box"><div className="so-t row"><div><b>Revenue, expenses &amp; balance</b><span>Weekly true revenue, expenses, and average daily balance.</span></div><span className="so-sel">Weekly ⌄</span></div>
      {weeks.length ? <svg viewBox={`0 0 ${W} ${H + 30}`} className="so-chart" role="img" aria-label="Weekly revenue, expenses and average daily balance">
        {ticks.map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="#3a3d43" strokeDasharray="5 4" /><text x="0" y={y(v) + 4} fill="#9aa0a8" fontSize="11">{k(v)}</text></g>)}
        {weeks.map((w, i) => { const cx = L + i * gw + gw / 2; return <g key={w.from}><rect x={cx - 26} y={y(w.revenue)} width="24" height={Math.max(0, H - y(w.revenue))} rx="3" fill="#3b6fb0" /><rect x={cx + 2} y={y(w.expenses)} width="24" height={Math.max(0, H - y(w.expenses))} rx="3" fill="#6b6f77" />
          {(weeks.length < 7 || i % 2 === 0) && <text x={cx} y={H + 20} textAnchor="middle" fill="#9aa0a8" fontSize="11">{short(w.from)}–{short(w.to)}</text>}</g>; })}
        {line && <polyline points={line} fill="none" stroke="#4cc864" strokeWidth="2.5" />}{weeks.map((w, i) => w.avg !== null && <circle key={i} cx={L + i * gw + gw / 2} cy={y(w.avg)} r="3.5" fill="#4cc864" />)}</svg> : <div className="dempty">No daily data for this statement</div>}
      <div className="so-leg"><span><i className="b" />True revenue</span><span><i className="y" />Expenses</span><span><i className="g" />Avg. daily balance</span><em>Select a week ⓘ</em></div>
      <div className="so-rec"><div><b>Balance reconciliation</b><span>Statement balances compared with the transaction roll-forward.</span></div><span>DIFFERENCE <b className={r.difference === 0 ? "gt" : "wt"}>{r.difference === null ? "N/A" : fmt(r.difference)}</b></span></div>
      <div className="so-3"><div><small>STARTING BALANCE</small><b>{s.opening_balance === null ? "—" : fmt(s.opening_balance)}</b></div><div><small>CALCULATED ENDING</small><b>{r.calculatedClosing === null ? "—" : fmt(r.calculatedClosing)}</b></div><div><small>STATEMENT ENDING</small><b>{s.closing_balance === null ? "—" : fmt(s.closing_balance)}</b></div></div></div>
    <div className="so-box"><div className="so-t row"><div><b>Weekly breakdown</b><span>The chart values in a precise week-by-week table.</span></div><span className="so-sel">Weekly ⌄</span></div>
      <table className="so-tab"><thead><tr><th>WEEK</th><th>TRUE REVENUE</th><th>EXPENSES</th><th>AVG. BALANCE</th></tr></thead><tbody>
        {[...weeks].reverse().map((w) => <tr key={w.from}><td>{fmtDate(w.from)} – {fmtDate(w.to)}</td><td>{fmt(w.revenue)}</td><td>{fmt(w.expenses)}</td><td>{w.avg === null ? "—" : fmt(w.avg)}</td></tr>)}</tbody></table></div>
    <details className="so-box so-det"><summary><span className="ic">☰</span><div><b>Complete details</b><span>Every calculated value and current underwriting context, grouped in one place.</span></div><em>Show details ⌄</em></summary>
      <table className="so-tab"><thead><tr><th>VALUE</th><th>AMOUNT</th><th>HOW IT IS CALCULATED</th></tr></thead><tbody>{u.metrics.map((x) => <tr key={x.name}><td>{x.label}</td><td>{show(x)}</td><td className="m">{x.method}</td></tr>)}</tbody></table></details>
  </div>;
}
