"use client";
import type { ExtractionReview } from "@/types";
import { api, useAction } from "./client";

const read = (v: string) => { try { return JSON.parse(v) as Record<string, unknown>; } catch { return {}; } };
function Review({ r }: { r: ExtractionReview }) {
  const { run, busy, error } = useAction();
  const x = read(r.extracted_json);
  const send = (action: string, correction?: object) => run(() => api("/api/reviews", "PATCH", { reviewId: r.review_id, action, correction }));
  return (
    <form className="detail" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); send("correct", { date: f.get("date"), description: f.get("description"), amount: Number(f.get("amount")), direction: f.get("direction") }); }}>
      <div className="warn">{r.issue} · page {r.pdf_page || "?"}</div>
      <div className="m mb-2">Source line: {r.source_text}</div>
      <div className="bar">
        <input className="input" type="date" name="date" required aria-label="Date" defaultValue={String(x.date ?? "")} />
        <input className="input flex-1" name="description" required aria-label="Description" defaultValue={String(x.description ?? "")} readOnly={!!r.tx_id} />
        <input className="input" type="number" step="0.01" min="0.01" name="amount" required aria-label="Amount" defaultValue={x.amount == null ? "" : Math.abs(Number(x.amount))} />
        <select className="input" name="direction" required aria-label="Direction" defaultValue={String(x.direction ?? (x.amount == null || !r.tx_id ? "" : Number(x.amount) > 0 ? "credit" : "debit"))}><option value="">Direction…</option><option value="credit">credit</option><option value="debit">debit</option></select>
        <button className="btn pri" disabled={busy}>Save correction</button>
        {r.tx_id && <button type="button" className="btn" disabled={busy} onClick={() => send("confirm")}>Confirm as read</button>}
        <button type="button" className="btn" disabled={busy} onClick={() => send("dismiss")}>Dismiss</button>
      </div>
      {error && <div className="err">{error}</div>}
    </form>
  );
}
export function Reviews({ reviews }: { reviews: ExtractionReview[] }) {
  const open = reviews.filter((r) => r.status === "open");
  return <section className="panel"><h3>Rows needing manual review ({open.length})</h3>{open.length ? open.map((r) => <Review key={r.review_id} r={r} />) : <p className="m">Nothing waiting.</p>}</section>;
}
