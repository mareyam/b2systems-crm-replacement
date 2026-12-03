"use client";
import { api, useAction } from "./client";

/** Removes one statement and its transactions after a confirmation. */
export function DeleteStatement({ id, label, count }: { id: string; label: string; count: number }) {
  const { run, busy, error } = useAction();
  return <>
    <button type="button" className="btn ds-btn" disabled={busy} title="Delete this statement" onClick={() => { if (window.confirm(`Delete ${label}?\n\nThis removes the statement and its ${count} transactions from the sheet. The PDF in Drive is kept. You can upload it again later.`)) run(() => api(`/api/statements/${encodeURIComponent(id)}`, "DELETE")); }}>{busy ? "Deleting…" : "Delete"}</button>
    {error && <small className="err">{error}</small>}
  </>;
}
