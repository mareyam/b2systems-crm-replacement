"use client";
import { api, useAction } from "./client";
import { reviewChoices, type CategoryKey } from "@/lib/transactions/categories";
import { fmtDate, fmtSigned, sum } from "@/lib/money";

export interface ReviewRow { id: string; date: string; description: string; amount: number; expected: string }

/** Everything the rules could not classify. Nothing here counts in revenue or expenses until a person chooses. */
export function ManualReview({ rows }: { rows: ReviewRow[] }) {
  const { run, busy, error } = useAction();
  if (!rows.length) return null;
  const money = (list: ReviewRow[]) => fmtSigned(sum(list.map((r) => r.amount)));
  return <section className="mr" id="manual-review">
    <h3>Underwriting incomplete: manual review required</h3>
    <p>{rows.length} transaction{rows.length === 1 ? " is" : "s are"} not classified ({money(rows.filter((r) => r.amount > 0))} in, {money(rows.filter((r) => r.amount < 0))} out). They are not counted in revenue or expenses until you choose.</p>
    {error && <div className="err">{error}</div>}
    <ul>{[...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).map((r) => <li key={r.id}>
      <div><span>{r.description}</span><small>{fmtDate(r.date)}</small></div>
      <b>{fmtSigned(r.amount)}</b>
      <select value="" disabled={busy} aria-label={`Classify ${r.description}`} onChange={(e) => run(() => api("/api/transactions", "PATCH", { items: [{ txId: r.id, expected: r.expected }], category: e.target.value as CategoryKey, reason: "Manual review" }))}>
        <option value="">Choose…</option>{reviewChoices(r.amount).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></li>)}</ul>
  </section>;
}
