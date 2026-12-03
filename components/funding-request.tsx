"use client";
import { useState } from "react";
import { api, useAction } from "./client";

/** What the merchant wants to borrow and why. Type it once; the lender emails fill in from it. */
export function FundingRequest({ dealId, amount, purpose }: { dealId: string; amount: string; purpose: string }) {
  const [a, setA] = useState(amount), [p, setP] = useState(purpose), { run, busy, error } = useAction(), [saved, setSaved] = useState(false);
  return (
    <div className="fr">
      <div className="dd-lab">Funding request</div>
      <label className="fr-f"><span>Amount requested</span><input value={a} onChange={(e) => { setA(e.target.value); setSaved(false); }} placeholder="$150,000" aria-label="Amount requested" /></label>
      <label className="fr-f"><span>Use of funds</span><input value={p} onChange={(e) => { setP(e.target.value); setSaved(false); }} placeholder="Equipment, payroll, inventory…" aria-label="Use of funds" /></label>
      <div className="fr-r">
        <button className="btn" disabled={busy} onClick={() => void run(async () => { const r = await api<{ requested_amount: string }>(`/api/deals/${encodeURIComponent(dealId)}/request`, "PATCH", { requested_amount: a, use_of_funds: p }); setA(r.requested_amount); setSaved(true); })}>{busy ? "Saving…" : "Save"}</button>
        {saved && <small className="fr-ok">Saved</small>}
        {error && <small className="mg-err">{error}</small>}
      </div>
    </div>
  );
}
