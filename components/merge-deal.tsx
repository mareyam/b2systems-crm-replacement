"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useAction } from "./client";

/** Moves this deal's statements into another deal, for example after an interrupted upload left a half-finished deal. */
export function MergeDeal({ dealId, options }: { dealId: string; options: { id: string; label: string }[] }) {
  const [target, setTarget] = useState(""), router = useRouter(), { run, busy, error } = useAction();
  if (!options.length) return null;
  const label = options.find((o) => o.id === target)?.label ?? "";
  return <span className="mg"><select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Merge into" className="mg-sel"><option value="">Merge into…</option>{options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
    <button className="btn" disabled={!target || busy} onClick={() => { if (window.confirm(`Move all statements and transactions from this deal into "${label}"? This deal will then be marked merged and hidden. Nothing is deleted.`)) void run(async () => { await api(`/api/deals/${encodeURIComponent(dealId)}/merge`, "POST", { targetDealId: target }); router.push(`/deals/${encodeURIComponent(target)}`); }); }}>{busy ? "Merging…" : "Merge"}</button>{error && <small className="mg-err">{error}</small>}</span>;
}
