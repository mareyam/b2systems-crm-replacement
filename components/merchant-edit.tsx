"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import { ENTITY_TYPES, INDUSTRIES, US_STATES, ROLES } from "@/lib/submit-options";
import type { Merchant } from "@/types";

export type ApplicantRow = Record<string, string>;
type F = [string, string, ("text" | "date" | "select")?, (readonly string[])?];
const stateOpts = US_STATES.map(([c]) => c);
const MERCHANT: F[] = [["trade_name", "Trade name (DBA)"], ["legal_name", "Legal name"], ["entity_type", "Type of entity", "select", ENTITY_TYPES], ["incorporation_date", "Incorporation date", "date"], ["industry", "Industry", "select", INDUSTRIES], ["tax_id_last4", "Business tax ID (last 4)"],
  ["phone", "Business phone"], ["email", "Business email"], ["website", "Website"], ["address", "Street address"], ["city", "City"], ["state", "State/region", "select", stateOpts], ["zip", "ZIP code"], ["country", "Country"], ["home_based", "Home based", "select", ["Yes", "No"]]];
const CRITERIA: F[] = [["monthly_revenue", "Monthly gross revenue ($)"], ["tib_years", "Time in business (years)"], ["credit_score", "Credit score minimum"], ["nsf_max", "NSF maximum"], ["positions_min", "Positions (minimum)"], ["positions_max", "Positions (maximum)"], ["daily_balance", "Daily balance ($)"]];
const APPLICANT: F[] = [["first_name", "First name"], ["last_name", "Last name"], ["email", "Email"], ["phone", "Phone"], ["role", "Role", "select", ROLES], ["date_of_birth", "Date of birth", "date"], ["ownership_pct", "Ownership %"], ["credit_score", "Credit score"], ["tax_id_last4", "Personal tax ID (last 4)"], ["street_address", "Street address"], ["city", "City"], ["state", "State/region", "select", stateOpts], ["zip", "ZIP code"], ["country", "Country"]];

const GROUPS: { title: string; sub: string; keys: string[] }[] = [
  { title: "Personal details", sub: "Identity information.", keys: ["first_name", "last_name", "date_of_birth", "role", "ownership_pct"] },
  { title: "Personal contact", sub: "Email and phone details.", keys: ["email", "phone"] },
  { title: "Personal tax & credit", sub: "Sensitive identity and credit information.", keys: ["credit_score", "tax_id_last4"] },
  { title: "Home address", sub: "Current residential address.", keys: ["street_address", "city", "state", "zip", "country"] },
];
/** The applicant (owner) in four groups: personal details, contact, tax and credit, home address. */
function ApplicantFields({ value, onChange }: { value: Record<string, string>; onChange: (k: string, v: string) => void }) {
  const started = APPLICANT.some(([k]) => k !== "country" && (value[k] ?? "").trim() !== "");
  return <>{GROUPS.map((g) => <fieldset className="me-grp" key={g.title}><legend><b>{g.title}</b><small>{g.sub}</small></legend>
    <div className="me-g">{g.keys.map((k) => { const f = APPLICANT.find((x) => x[0] === k)!; return <Field key={k} f={f} value={value[k] ?? ""} onChange={(v) => onChange(k, v)} required={started && (k === "first_name" || k === "last_name")} />; })}</div></fieldset>)}</>;
}

function Field({ f, value, onChange, required }: { f: F; value: string; onChange: (v: string) => void; required?: boolean }) {
  const [k, label, kind = "text", opts] = f;
  return <label className={k === "address" || k === "street_address" ? "me-wide" : ""}><span>{label}{required && " *"}</span>
    {kind === "select" ? <select value={value} onChange={(e) => onChange(e.target.value)}><option value="" />{[...new Set([...(opts ?? []), ...(value ? [value] : [])])].map((o) => <option key={o}>{o}</option>)}</select>
      : <input type={kind} value={value} required={required} onChange={(e) => onChange(e.target.value)} />}</label>;
}

/** The merchant's name on the deal. Click it to open every merchant and applicant detail, editable. */
export function MerchantEdit({ merchant: m, applicants }: { merchant: Merchant; applicants: ApplicantRow[] }) {
  const [open, setOpen] = useState(false), { run, busy, error } = useAction();
  const [mv, setMv] = useState<Record<string, string>>(() => Object.fromEntries([...MERCHANT, ...CRITERIA].map(([k]) => [k, k === "tib_years" ? (m.time_in_business_months ? String(Math.round((Number(m.time_in_business_months) / 12) * 10) / 10) : "") : String((m as unknown as Record<string, string>)[k] ?? "")])));
  const [apps, setApps] = useState<ApplicantRow[]>(() => (applicants.length ? applicants.slice(0, 1) : [{ applicant_id: "", country: "United States" } as ApplicantRow]).map((a) => Object.fromEntries([["applicant_id", a.applicant_id ?? ""], ...APPLICANT.map(([k]) => [k, a[k] ?? ""])])));
  const setApp = (i: number, k: string, v: string) => setApps(apps.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const save = () => run(async () => {
    await api(`/api/merchants/${encodeURIComponent(m.merchant_id)}`, "PATCH", { ...mv, tib_years: undefined, time_in_business_months: mv.tib_years ? String(Math.round(Number(mv.tib_years) * 12)) : "", expectedUpdatedAt: m.updated_at });
    if (apps[0]?.first_name || apps[0]?.last_name) await api(`/api/merchants/${encodeURIComponent(m.merchant_id)}/applicants`, "PATCH", { applicants: apps });
    setOpen(false);
  });
  return <>
    <button type="button" className="dd-mh me-btn" onClick={() => setOpen(true)} title="Edit merchant details"><span className="av">{m.legal_name.charAt(0)}</span><div><b>{m.legal_name}</b><small>{m.state || "—"}</small><small>{m.industry}</small></div><i>✎</i></button>
    {open && <div className="me-back" onClick={() => setOpen(false)}><form className="me-pop" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="me-h"><b>Merchant details</b><button type="button" onClick={() => setOpen(false)} aria-label="Close">✕</button></div>
      <div className="me-s">MERCHANT</div>
      <div className="me-g">{MERCHANT.map((f) => <Field key={f[0]} f={f} value={mv[f[0]] ?? ""} onChange={(v) => setMv({ ...mv, [f[0]]: v })} required={f[0] === "legal_name"} />)}</div>
      <div className="me-s">LENDER CRITERIA <small>Used to suggest lenders. Leave empty to use the numbers worked out from the statements.</small></div>
      <div className="me-g">{CRITERIA.map((f) => <Field key={f[0]} f={f} value={mv[f[0]] ?? ""} onChange={(v) => setMv({ ...mv, [f[0]]: v })} />)}</div>
      <div className="me-s">APPLICANT</div>
      {apps.map((a, i) => <div className="me-app" key={i}><ApplicantFields value={a} onChange={(k, v) => setApp(i, k, v)} /></div>)}
      {error && <div className="err">{error}</div>}
      <div className="me-f"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
    </form></div>}
  </>;
}

/** "Add merchant": one form with the business details, the lender criteria and the owner (applicant) together. */
export function MerchantCreate() {
  const router = useRouter(), [open, setOpen] = useState(false), { run, busy, error } = useAction();
  const [mv, setMv] = useState<Record<string, string>>({ country: "United States", home_based: "No" });
  const [ap, setAp] = useState<Record<string, string>>({ country: "United States" });
  const save = () => run(async () => {
    const r = await api<{ merchant_id: string }>("/api/merchants", "POST", { ...mv, tib_years: undefined, time_in_business_months: mv.tib_years ? String(Math.round(Number(mv.tib_years) * 12)) : "" });
    if (ap.first_name || ap.last_name) await api(`/api/merchants/${encodeURIComponent(r.merchant_id)}/applicants`, "PATCH", { applicants: [{ applicant_id: "", ...ap }] });
    setOpen(false); router.push(`/merchants/${r.merchant_id}`);
  });
  return <>
    <button type="button" className="btn pri" onClick={() => setOpen(true)}>+ Add merchant</button>
    {open && <div className="me-back" onClick={() => setOpen(false)}><form className="me-pop" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="me-h"><b>Create merchant</b><button type="button" onClick={() => setOpen(false)} aria-label="Close">✕</button></div>
      <div className="me-s">MERCHANT</div>
      <div className="me-g">{MERCHANT.map((f) => <Field key={f[0]} f={f} value={mv[f[0]] ?? ""} onChange={(v) => setMv({ ...mv, [f[0]]: v })} required={f[0] === "legal_name"} />)}</div>
      <div className="me-s">LENDER CRITERIA <small>Stored with the merchant. Leave empty if you don&apos;t know yet.</small></div>
      <div className="me-g">{CRITERIA.map((f) => <Field key={f[0]} f={f} value={mv[f[0]] ?? ""} onChange={(v) => setMv({ ...mv, [f[0]]: v })} />)}</div>
      <div className="me-s">APPLICANT <small>The owner. Optional.</small></div>
      <div className="me-app"><ApplicantFields value={ap} onChange={(k, v) => setAp({ ...ap, [k]: v })} /></div>
      {error && <div className="err">{error}</div>}
      <div className="me-f"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Create merchant"}</button></div>
    </form></div>}
  </>;
}
