"use client";
import { api, useAction } from "./client";

export function DeleteDeal({ id, name }: { id: string; name: string }) {
  const { run, busy, error } = useAction();
  return <div className="del-deal">
    <button type="button" disabled={busy} aria-label={`Delete deal ${name}`} onClick={() => { if (window.confirm(`Delete this deal for ${name}?\n\nThis permanently removes the deal, its statements, transactions and emails from the app's Google Sheet. It cannot be undone from the app.\n\nPDFs in Drive and records in GoHighLevel are kept.`)) run(() => api(`/api/deals/${encodeURIComponent(id)}/delete`, "POST", {})); }}>{busy ? "Deleting…" : "Delete"}</button>
    {error && <small className="err">{error}</small>}
  </div>;
}
