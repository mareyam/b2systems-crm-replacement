"use client";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import type { Merchant } from "@/types";

const FIELDS: [keyof Merchant, string][] = [["legal_name", "Legal name"], ["owner", "Owner"], ["email", "Email"], ["phone", "Phone"], ["address", "Address"], ["state", "State (2 letters)"], ["industry", "Industry"], ["time_in_business_months", "Time in business (months)"], ["credit_score", "Credit score"]];
export function MerchantForm({ merchant }: { merchant?: Merchant }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const data = Object.fromEntries(new FormData(form)); run(async () => {
      if (merchant) await api(`/api/merchants/${encodeURIComponent(merchant.merchant_id)}`, "PATCH", { ...data, expectedUpdatedAt: merchant.updated_at });
      else { const r = await api<{ merchant_id: string }>("/api/merchants", "POST", data); form.reset(); router.push(`/merchants/${r.merchant_id}`); }
    }); }}>
      <h3>{merchant ? "Contact and business details" : "New merchant"}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map(([k, label]) => <label key={k} className="grid gap-1"><span className="k">{label}</span><input className="input" name={k} required={k === "legal_name"} defaultValue={merchant?.[k] ?? ""} /></label>)}
      </div>
      <button className="btn pri mt-3" disabled={busy}>{merchant ? "Save changes" : "Create merchant"}</button>
      {error && <div className="err">{error}</div>}
    </form>
  );
}
export function NewDealButton({ merchantId }: { merchantId: string }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  return <span><button className="btn pri" disabled={busy} onClick={() => run(async () => { const r = await api<{ deal_id: string }>("/api/deals", "POST", { merchant_id: merchantId }); router.push(`/deals/${r.deal_id}`); })}>New funding application</button>{error && <span className="bad ml-2">{error}</span>}</span>;
}
