"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import { KINDS, amount } from "@/lib/submissions/model";

const FIELDS = [["offer_amount", "Offer amount"], ["factor_rate", "Factor rate"], ["term", "Term"], ["frequency", "Daily or weekly"], ["payment", "Payment"], ["funded_amount", "Funded amount"], ["decline_reason", "Decline reason"]] as const;

export function AddUpdate({ submissionId }: { submissionId: string }) {
  const { run, error, busy } = useAction(), router = useRouter(), [kind, setKind] = useState("note");
  const show = (k: string) => (kind === "declined" ? k === "decline_reason" : kind === "funded" ? k === "funded_amount" : ["offer", "approved", "preapproved"].includes(kind) && !["funded_amount", "decline_reason"].includes(k));
  return <form className="sb-form" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await run(() => api(`/api/submissions/${encodeURIComponent(submissionId)}/update`, "POST", Object.fromEntries(new FormData(form))))) { form.reset(); setKind("note"); router.refresh(); } }}>
    <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What happened">{Object.entries(KINDS).filter(([k]) => k !== "none").map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
    {kind === "balance" && <><input name="loan_lender" placeholder="Loan lender" /><input name="balance" placeholder="Balance left" /></>}
    {FIELDS.filter(([k]) => show(k)).map(([k, n]) => <input key={k} name={k} placeholder={n} />)}
    <input name="note" placeholder="Update or note" className="wide" /><input name="next_action" placeholder="Next action" />
    <button disabled={busy}>{busy ? "Saving…" : "Add update"}</button>{error && <small className="sb-err">{error}</small>}</form>;
}

export function Review({ submissionId, eventId }: { submissionId: string; eventId: string }) {
  const { run, error, busy } = useAction(), router = useRouter();
  const set = async (review: string) => { if (await run(() => api(`/api/submissions/${encodeURIComponent(submissionId)}/update`, "POST", { event_id: eventId, review }))) router.refresh(); };
  return <span className="sb-rev"><b>Needs review</b><button disabled={busy} onClick={() => set("confirmed")}>Confirm</button><button disabled={busy} onClick={() => set("rejected")}>Reject</button>{error && <small className="sb-err">{error}</small>}</span>;
}

/** The funded amount, typed straight into the Submissions table. Saving it marks the submission Funded. */
export function FundedAmount({ submissionId, value }: { submissionId: string; value: string }) {
  const { run, error, busy } = useAction(), router = useRouter(), [open, setOpen] = useState(false), [text, setText] = useState("");
  if (!open) return <>{value && <b>{value} </b>}<button type="button" onClick={() => setOpen(true)}>{value ? "Edit" : "Add amount"}</button></>;
  return <form className="sb-fund" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api(`/api/submissions/${encodeURIComponent(submissionId)}/update`, "POST", { kind: "funded", funded_amount: text }))) { setOpen(false); setText(""); router.refresh(); } }}>
    <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Amount" inputMode="decimal" aria-label="Funded amount" />
    <button disabled={busy || !amount(text)}>{busy ? "Saving…" : "Save"}</button><button type="button" onClick={() => setOpen(false)}>Cancel</button>{error && <small className="sb-err">{error}</small>}</form>;
}
