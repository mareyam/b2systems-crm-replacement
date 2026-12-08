"use client";
import { useState } from "react";
import { api, useAction } from "./client";
import { reviewChoices, type CategoryKey } from "@/lib/transactions/categories";
import { payerOf, reviewSuggestion } from "@/lib/transactions/review-suggestion";
import { fmtDate, fmtSigned, sum } from "@/lib/money";

export interface ReviewRow { id: string; date: string; description: string; amount: number; expected: string }

/** Everything the rules could not classify, with a suggested answer pre-selected. Nothing counts until it is saved. */
export function ManualReview({ rows }: { rows: ReviewRow[] }) {
  const { run, busy, error } = useAction();
  const [changed, setChanged] = useState<Record<string, CategoryKey>>({});
  if (!rows.length) return null;
  const times = new Map<string, number>();
  for (const r of rows) times.set(payerOf(r.description), (times.get(payerOf(r.description)) ?? 0) + 1);
  const hint = (r: ReviewRow) => reviewSuggestion(r.description, r.amount, times.get(payerOf(r.description))!);
  const choice = (r: ReviewRow) => changed[r.id] ?? hint(r).key;
  const label = (r: ReviewRow, key: CategoryKey) => reviewChoices(r.amount).find(([k]) => k === key)?.[1] ?? key;
  const save = (list: ReviewRow[]) => run(async () => {
    for (const category of new Set(list.map(choice))) await api("/api/transactions", "PATCH", { items: list.filter((r) => choice(r) === category).map((r) => ({ txId: r.id, expected: r.expected })), category, reason: "Manual review" });
  });
  const money = (list: ReviewRow[]) => fmtSigned(sum(list.map((r) => r.amount)));
  return <section className="mr" id="manual-review">
    <h3>Underwriting incomplete: manual review required</h3>
    <p>{rows.length} transaction{rows.length === 1 ? " is" : "s are"} not classified ({money(rows.filter((r) => r.amount > 0))} in, {money(rows.filter((r) => r.amount < 0))} out). My suggestion is already selected on each one. Change any dropdown, then save. Nothing counts until you save.</p>
    <button type="button" className="btn" disabled={busy} onClick={() => { if (window.confirm(`Save all ${rows.length} with the choices shown?`)) save(rows); }}>{busy ? "Saving…" : `Save all ${rows.length}`}</button>
    {error && <div className="err">{error}</div>}
    <ul>{[...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).map((r) => <li key={r.id}>
      <div><span>{r.description}</span><small>{fmtDate(r.date)} · My suggestion: {label(r, hint(r).key)} ({hint(r).why})</small></div>
      <b>{fmtSigned(r.amount)}</b>
      <select value={choice(r)} disabled={busy} aria-label={`Classify ${r.description}`} onChange={(e) => setChanged({ ...changed, [r.id]: e.target.value as CategoryKey })}>
        {reviewChoices(r.amount).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
      </select>
      <button type="button" className="btn" disabled={busy} onClick={() => save([r])}>Save</button></li>)}</ul>
  </section>;
}
