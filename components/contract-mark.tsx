"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";

export function ContractMark({ dealId, event, label, undo }: { dealId: string; event: string; label: string; undo?: boolean }) {
  const router = useRouter(); const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function mark() {
    setBusy(true); setErr("");
    try { await api(`/api/deals/${encodeURIComponent(dealId)}/contract`, "POST", { event, undo }); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <><button className={undo ? "sp-link" : "btn"} disabled={busy} onClick={mark}>{busy ? "Saving…" : label}</button>{err && <span className="sp-err">{err}</span>}</>;
}
