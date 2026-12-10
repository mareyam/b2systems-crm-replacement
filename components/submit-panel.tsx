"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";
import { ENTITY_TYPES, INDUSTRIES, ROLES, US_STATES, last4 } from "@/lib/submit-options";

type Kind = "application" | "statement";
interface Item { file: File; kind: Kind; state: "ready" | "working" | "done" | "failed"; msg: string }
const guess = (n: string): Kind => (/appl|app[_\- ]|form/i.test(n) ? "application" : "statement");
const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
export const OPEN_SUBMIT = "open-submit-deal";

/** Uploads one deal's PDFs to an existing deal, one request per file, and reports progress per file. */
async function uploadOne(dealId: string, items: Item[], i: number, set: (i: number, p: Partial<Item>) => void) {
  set(i, { state: "working", msg: items[i].kind === "statement" ? "Uploading and reading…" : "Uploading…" });
  try {
    const form = new FormData(); form.set("file", items[i].file);
    if (items[i].kind === "statement") { const r = await api<{ added: number; reconciliation: string; duplicate: boolean }>(`/api/deals/${encodeURIComponent(dealId)}/statements`, "POST", form); set(i, { state: "done", msg: r.duplicate ? "Already uploaded" : `${r.added} transactions · reconciliation ${r.reconciliation}` }); }
    else { await api(`/api/deals/${encodeURIComponent(dealId)}/documents`, "POST", form); set(i, { state: "done", msg: "Stored with the deal" }); }
  } catch (e) { set(i, { state: "failed", msg: e instanceof Error ? e.message : String(e) }); }
}
const finish = (dealId: string) => api<{ merchantName: string; status: string; note: string }>("/api/submit-deal", "PATCH", { dealId });
async function uploadAll(dealId: string, items: Item[], set: (i: number, p: Partial<Item>) => void) {
  for (let i = 0; i < items.length; i++) if (items[i].state !== "done") await uploadOne(dealId, items, i, set); // only what has not gone through yet
  return api<{ merchantName: string; status: string; note: string }>("/api/submit-deal", "PATCH", { dealId });
}

const Drop = ({ title, hint, busy, onFiles, multiple = true }: { title: string; hint: string; busy: boolean; onFiles: (f: File[]) => void; multiple?: boolean }) => {
  const ref = useRef<HTMLInputElement>(null); const [drag, setDrag] = useState(false);
  return <div className={`sp-drop${drag ? " drag" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) onFiles([...e.dataTransfer.files]); }}>
    <span className="sp-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18M12 12v7M9.5 14.5L12 12l2.5 2.5" /></svg></span>
    <b>{title} <em>*</em></b><span>{hint}</span><small>PDF only</small>
    <input ref={ref} type="file" accept="application/pdf" multiple={multiple} hidden onChange={(e) => { if (e.target.files) onFiles([...e.target.files]); e.target.value = ""; }} />
    <button className="sp-add" disabled={busy} onClick={() => ref.current?.click()}>Add Files</button></div>;
};

function FileList({ items, set, setItems, busy, locked, retry }: { items: Item[]; set: (i: number, p: Partial<Item>) => void; setItems: (f: (l: Item[]) => Item[]) => void; busy: boolean; locked: boolean; retry?: (i: number) => void }) {
  if (!items.length) return null;
  return <ul className="sp-list">{items.map((it, i) => <li key={i} className={it.state}>{it.state === "working" ? <i className="spin" /> : it.state === "done" ? <i className="sp-mark ok">✓</i> : it.state === "failed" ? <i className="sp-mark no">!</i> : null}<div><b>{it.file.name}</b><small>{(it.file.size / 1048576).toFixed(1)} MB{it.msg ? ` · ${it.msg}` : busy ? " · Waiting" : ""}</small></div>
    <select value={it.kind} disabled={busy || locked} onChange={(e) => set(i, { kind: e.target.value as Kind })} aria-label="File type"><option value="statement">Bank statement</option><option value="application">Application</option></select>
    {it.state === "failed" && retry && !busy && <button className="sp-retry" onClick={() => retry(i)}>Retry</button>}
    {!busy && !locked && <button aria-label="Remove" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>✕</button>}</li>)}</ul>;
}

function useItems() {
  const [items, setItems] = useState<Item[]>([]); const [err, setErr] = useState("");
  const add = (list: File[]) => {
    const bad: string[] = [], ok: Item[] = [];
    for (const f of list) { if (!isPdf(f)) bad.push(`${f.name} is not a PDF`); else ok.push({ file: f, kind: guess(f.name), state: "ready", msg: "" }); }
    setErr(bad.join(". ")); setItems((l) => [...l, ...ok.filter((n) => !l.some((x) => x.file.name === n.file.name && x.file.size === n.file.size))]);
  };
  const set = (i: number, p: Partial<Item>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return { items, setItems, add, set, err, setErr };
}

type Done = { dealId: string; name: string; status: string; note: string };
const DoneBox = ({ d, onClose }: { d: Done; onClose: () => void }) => <div className="sp-ok"><b>Deal submitted</b><span>{d.name} · status {d.status}</span>{d.note && <span>{d.note}</span>}<Link href={`/deals/${d.dealId}`} onClick={onClose}>View deal ›</Link></div>;

/** Always-visible progress above the buttons while the deal is being sent. */
function Progress({ items }: { items: Item[] }) {
  const at = items.findIndex((x) => x.state === "working"), done = items.filter((x) => x.state === "done" || x.state === "failed").length;
  const text = at >= 0 ? `Reading file ${at + 1} of ${items.length}: ${items[at].file.name}` : done === items.length ? "Finishing up…" : "Saving merchant details…";
  return <div className="sp-prog" role="status"><div><i className="spin" /><span><b>{text}</b><small>This can take a few minutes. Keep this window open.</small></span></div>
    <progress value={done} max={items.length} /></div>;
}

/* ---------------- Form tab ---------------- */
interface Ap { first_name: string; last_name: string; email: string; phone: string; role: string; dob: string; own: string; credit: string; tax: string; street: string; city: string; state: string; zip: string; country: string; open: boolean }
const blankAp = (): Ap => ({ first_name: "", last_name: "", email: "", phone: "", role: "", dob: "", own: "", credit: "", tax: "", street: "", city: "", state: "", zip: "", country: "United States", open: true });
const Field = ({ label, req, children, wide }: { label: string; req?: boolean; children: ReactNode; wide?: boolean }) => <label className={`ff${wide ? " wide" : ""}`}><span>{label}{req && <em>*</em>}</span>{children}</label>;
const Sect = ({ children }: { children: ReactNode }) => <div className="fs"><span>{children}</span><i /></div>;

function FormTab({ onClose, refresh }: { onClose: () => void; refresh: () => void }) {
  const [m, setM] = useState({ trade: "", legal: "", entity: "", inc: "", industry: "", tax: "", itin: false, phone: "", email: "", website: "", street: "", city: "", state: "", zip: "", country: "United States", home: "", amount: "", purpose: "" });
  const [aps, setAps] = useState<Ap[]>([blankAp()]);
  const { items, setItems, add, set, err, setErr } = useItems(); const [busy, setBusy] = useState(false), [done, setDone] = useState<Done | null>(null), [dealId, setDealId] = useState("");
  const M = (k: keyof typeof m) => ({ value: m[k] as string, onChange: (e: { target: { value: string } }) => setM({ ...m, [k]: e.target.value }) });
  const A = (i: number, k: keyof Ap) => ({ value: aps[i][k] as string, onChange: (e: { target: { value: string } }) => setAps((l) => l.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))) });
  const stateOpts = <><option value="">State/region</option>{US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</>;
  const [sender, setSender] = useState(() => { try { return localStorage.getItem("em-name") ?? ""; } catch { return ""; } });
  async function submit() {
    const miss: string[] = [];
    for (const [k, v] of [["Trade name", m.trade], ["Legal name", m.legal], ["Type of entity", m.entity], ["Incorporation date", m.inc], ["Industry", m.industry], ["Business tax ID", m.tax], ["Street address", m.street], ["City", m.city], ["State", m.state], ["ZIP code", m.zip], ["Home based", m.home]] as const) if (!v.trim()) miss.push(k);
    aps.forEach((a, i) => { for (const [k, v] of [["First name", a.first_name], ["Last name", a.last_name], ["Date of birth", a.dob], ["Ownership %", a.own], ["Credit score", a.credit], ["Personal tax ID", a.tax], ["Street address", a.street], ["City", a.city], ["State", a.state], ["ZIP code", a.zip]] as const) if (!v.trim()) miss.push(`Applicant ${i + 1}: ${k}`); });
    if (!items.some((x) => x.kind === "statement")) miss.push("Bank statements");
    if (miss.length) { setErr(`Required: ${miss.slice(0, 6).join(", ")}${miss.length > 6 ? ` and ${miss.length - 6} more` : ""}.`); return; }
    setBusy(true); setErr(""); setItems((l) => l.map((x) => (x.state === "done" ? x : { ...x, state: "ready", msg: "" })));
    try {
      // pressing Submit again after a failure carries on with the same deal: nothing is created twice and finished files are skipped
      const deal_id = dealId || (await api<{ deal_id: string }>("/api/submit-deal/form", "POST", {
        legal_name: m.legal, trade_name: m.trade, entity_type: m.entity, incorporation_date: m.inc, industry: m.industry, tax_id_last4: last4(m.tax), phone: m.phone, email: m.email, website: m.website,
        street: m.street, city: m.city, state: m.state, zip: m.zip, country: m.country, home_based: m.home,
        applicants: aps.map((a) => ({ first_name: a.first_name, last_name: a.last_name, email: a.email, phone: a.phone, role: a.role, date_of_birth: a.dob, ownership_pct: a.own, credit_score: a.credit, tax_id_last4: last4(a.tax), street_address: a.street, city: a.city, state: a.state, zip: a.zip, country: a.country })),
      })).deal_id;
      setDealId(deal_id);
      if (m.amount.trim() || m.purpose.trim()) await api(`/api/deals/${encodeURIComponent(deal_id)}/request`, "PATCH", { requested_amount: m.amount, use_of_funds: m.purpose });
      const fin = await uploadAll(deal_id, items, set); setDone({ dealId: deal_id, name: m.legal, status: fin.status, note: fin.note }); refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  // a file that was refused is sent again on its own: the deal and the other files stay as they are
  async function retry(i: number) {
    setBusy(true); setErr("");
    try { await uploadOne(dealId, items, i, set); const fin = await finish(dealId); setDone({ dealId, name: m.legal, status: fin.status, note: fin.note }); refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <>
    <div className="sp-fund"><b>Funding request</b><small>These fill in the email to funders. You can still change them there.</small>
      <div><label><span>Your name</span><input value={sender} onChange={(e) => { setSender(e.target.value); try { localStorage.setItem("em-name", e.target.value); } catch { /* ignore */ } }} placeholder="Maryam" /></label>
        <label><span>Amount requested</span><input {...M("amount")} placeholder="$150,000" inputMode="decimal" /></label>
        <label className="wide"><span>Use of funds</span><input {...M("purpose")} placeholder="Equipment, payroll, inventory..." /></label></div></div>
    <Sect>BANK STATEMENTS</Sect>
    <Drop title="Upload bank statements" hint="Upload one or more bank statement PDFs covering at least 3 consecutive months." busy={busy} onFiles={(f) => add(f)} />
    <FileList items={items} set={set} setItems={setItems} busy={busy} locked={!!done} retry={dealId ? retry : undefined} />
    <Sect>MERCHANT</Sect>
    <div className="fg">
      <Field label="Trade name (DBA)" req wide><input {...M("trade")} /></Field><Field label="Legal name" req wide><input {...M("legal")} /></Field>
      <Field label="Type of entity" req><select {...M("entity")}><option value="" />{ENTITY_TYPES.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Incorporation date" req><input type="date" {...M("inc")} /></Field>
      <Field label="Industry" req wide><select {...M("industry")}><option value="" />{INDUSTRIES.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Business tax ID (EIN / ITIN / SSN)" req wide><div className="tax"><input inputMode="numeric" autoComplete="off" {...M("tax")} /><label><input type="checkbox" checked={m.itin} onChange={(e) => setM({ ...m, itin: e.target.checked })} /> ITIN</label></div></Field>
      <Field label="Business phone" wide><input type="tel" {...M("phone")} /></Field><Field label="Business email" wide><input type="email" {...M("email")} /></Field><Field label="Website" wide><input {...M("website")} /></Field>
      <Field label="Street address" req wide><input {...M("street")} /></Field>
      <Field label="City" req><input {...M("city")} /></Field><Field label="State/region" req><select {...M("state")}>{stateOpts}</select></Field>
      <Field label="ZIP Code" req><input {...M("zip")} /></Field><Field label="Country" req><select {...M("country")}><option>United States</option><option>Canada</option></select></Field>
      <Field label="Home based" req><select {...M("home")}><option value="" /><option>Yes</option><option>No</option></select></Field></div>
    <Sect>APPLICANT</Sect>
    {aps.slice(0, 1).map((a, i) => <div className="ap" key={i}>
      {<div className="fg">
        <Field label="First name" req><input {...A(i, "first_name")} /></Field><Field label="Last name" req><input {...A(i, "last_name")} /></Field>
        <Field label="Email" wide><input type="email" {...A(i, "email")} /></Field><Field label="Phone" wide><input type="tel" {...A(i, "phone")} /></Field>
        <Field label="Role"><select {...A(i, "role")}><option value="" />{ROLES.map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Date of birth" req><input type="date" {...A(i, "dob")} /></Field>
        <Field label="Ownership %" req><input type="number" min="0" max="100" {...A(i, "own")} /></Field><Field label="Credit score" req><input type="number" min="300" max="850" {...A(i, "credit")} /></Field>
        <Field label="Personal tax ID (SSN / ITIN)" req wide><input inputMode="numeric" autoComplete="off" {...A(i, "tax")} /></Field>
        <Field label="Street address" req wide><input {...A(i, "street")} /></Field>
        <Field label="City" req><input {...A(i, "city")} /></Field><Field label="State/region" req><select {...A(i, "state")}>{stateOpts}</select></Field>
        <Field label="ZIP Code" req><input {...A(i, "zip")} /></Field><Field label="Country" req><select {...A(i, "country")}><option>United States</option><option>Canada</option></select></Field></div>}</div>)}
    <p className="sp-fine">Only the last four digits of tax IDs are kept. The full number is never sent or saved.</p>
    {err && <p className="sp-err">{err}</p>}{done && <DoneBox d={done} onClose={onClose} />}
    <div className="sp-foot">{busy && <Progress items={items} />}<button className="sp-close" onClick={onClose} disabled={busy}>Close</button>{!done && <button className="sp-sub" onClick={submit} disabled={busy}>{busy ? <><i className="spin" /> Submitting…</> : "Submit"}</button>}</div></>;
}

/** Slide-over for "Submit deal": one form, bank statements first. */
export function SubmitPanel() {
  const [open, setOpen] = useState(false), [key, setKey] = useState(0);
  const router = useRouter();
  useEffect(() => { const h = () => setOpen(true); window.addEventListener(OPEN_SUBMIT, h); return () => window.removeEventListener(OPEN_SUBMIT, h); }, []);
  if (!open) return null;
  const close = () => { setOpen(false); setKey((k) => k + 1); };
  return <><div className="sp-scrim" onClick={close} /><aside className="sp" role="dialog" aria-label="Submit deal">
    <div className="sp-main"><button className="sp-x" onClick={close} aria-label="Close">✕</button><h2>Submit deal</h2>
      <div key={key} className="sp-body"><FormTab onClose={close} refresh={() => router.refresh()} /></div></div>
  </aside></>;
}
