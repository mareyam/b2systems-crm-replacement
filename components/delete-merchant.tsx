"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";

/** Deletes a merchant after the person types the business name. */
export function DeleteMerchant({ id, name }: { id: string; name: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function remove() {
    const typed = window.prompt(`Delete ${name}?\n\nThis permanently removes the merchant, all their deals, statements, transactions and emails from the app's Google Sheet. It cannot be undone from the app.\n\nPDFs in Drive and records in GoHighLevel are kept.\n\nType the business name to confirm:`);
    if (typed === null) return;
    setBusy(true); setErr("");
    try { await api(`/api/merchants/${encodeURIComponent(id)}/delete`, "POST", { name: typed }); router.push("/merchants"); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }
  return <><button type="button" className="btn ds-btn" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete merchant"}</button>{err && <small className="err">{err}</small>}</>;
}
