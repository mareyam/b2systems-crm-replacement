"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { unzipSync } from "fflate";
import { api } from "./client";
import { ENTITY_TYPES, INDUSTRIES, ROLES, US_STATES, last4 } from "@/lib/submit-options";

type Kind = "application" | "statement";
interface Item { file: File; kind: Kind; state: "ready" | "working" | "done" | "failed"; msg: string }
const MAX = 22 * 1024 * 1024;
const guess = (n: string): Kind => (/appl|app[_\- ]|form/i.test(n) ? "application" : "statement");
const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
export const OPEN_SUBMIT = "open-submit-deal";

/** Uploads one deal's PDFs to an existing deal, one request per file, and reports progress per file. */
async function uploadAll(dealId: string, items: Item[], set: (i: number, p: Partial<Item>) => void) {
  for (let i = 0; i < items.length; i++) {
    set(i, { state: "working", msg: items[i].kind === "statement" ? "Uploading and reading…" : "Uploading…" });
    try {
      const form = new FormData(); form.set("file", items[i].file);
      if (items[i].kind === "statement") { const r = await api<{ added: number; reconciliation: string; duplicate: boolean }>(`/api/deals/${encodeURIComponent(dealId)}/statements`, "POST", form); set(i, { state: "done", msg: r.duplicate ? "Already uploaded" : `${r.added} transactions · reconciliation ${r.reconciliation}` }); }
      else { await api(`/api/deals/${encodeURIComponent(dealId)}/documents`, "POST", form); set(i, { state: "done", msg: "Stored with the deal" }); }
    } catch (e) { set(i, { state: "failed", msg: e instanceof Error ? e.message : String(e) }); }
  }
  return api<{ merchantName: string; status: string; note: string }>("/api/submit-deal", "PATCH", { dealId });
}

const Drop = ({ title, hint, busy, onFiles, multiple = true }: { title: string; hint: string; busy: boolean; onFiles: (f: File[]) => void; multiple?: boolean }) => {
  const ref = useRef<HTMLInputElement>(null); const [drag, setDrag] = useState(false);
  return <div className={`sp-drop${drag ? " drag" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) onFiles([...e.dataTransfer.files]); }}>
    <span className="sp-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18M12 12v7M9.5 14.5L12 12l2.5 2.5" /></svg></span>
    <b>{title} <em>*</em></b><span>{hint}</span><small>PDF only · 22 MB per file</small>
    <input ref={ref} type="file" accept="application/pdf" multiple={multiple} hidden onChange={(e) => { if (e.target.files) onFiles([...e.target.files]); e.target.value = ""; }} />
    <button className="sp-add" disabled={busy} onClick={() => ref.current?.click()}>Add Files</button></div>;
};

function FileList({ items, set, setItems, busy, locked }: { items: Item[]; set: (i: number, p: Partial<Item>) => void; setItems: (f: (l: Item[]) => Item[]) => void; busy: boolean; locked: boolean }) {
  if (!items.length) return null;
  return <ul className="sp-list">{items.map((it, i) => <li key={i} className={it.state}><div><b>{it.file.name}</b><small>{(it.file.size / 1048576).toFixed(1)} MB{it.msg ? ` · ${it.msg}` : ""}</small></div>
    <select value={it.kind} disabled={busy || locked} onChange={(e) => set(i, { kind: e.target.value as Kind })} aria-label="File type"><option value="statement">Bank statement</option><option value="application">Application</option></select>
    {!busy && !locked && <button aria-label="Remove" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>✕</button>}</li>)}</ul>;
}

function useItems() {
  const [items, setItems] = useState<Item[]>([]); const [err, setErr] = useState("");
  const add = (list: File[]) => {
    const bad: string[] = [], ok: Item[] = [];
    for (const f of list) { if (!isPdf(f)) bad.push(`${f.name} is not a PDF`); else if (f.size > MAX) bad.push(`${f.name} is over 22 MB`); else ok.push({ file: f, kind: guess(f.name), state: "ready", msg: "" }); }
    setErr(bad.join(". ")); setItems((l) => [...l, ...ok.filter((n) => !l.some((x) => x.file.name === n.file.name && x.file.size === n.file.size))]);
  };
  const set = (i: number, p: Partial<Item>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return { items, setItems, add, set, err, setErr };
}

type Done = { dealId: string; name: string; status: string; note: string };
const DoneBox = ({ d, onClose }: { d: Done; onClose: () => void }) => <div className="sp-ok"><b>Deal submitted</b><span>{d.name} · status {d.status}</span>{d.note && <span>{d.note}</span>}<Link href={`/deals/${d.dealId}`} onClick={onClose}>View deal ›</Link></div>;

/* ---------------- File tab ---------------- */
function FileTab({ onClose, refresh }: { onClose: () => void; refresh: () => void }) {
  const { items, setItems, add, set, err, setErr } = useItems(); const [busy, setBusy] = useState(false), [done, setDone] = useState<Done | null>(null);
  const statements = items.filter((i) => i.kind === "statement").length;
  async function submit() {
    if (!statements) { setErr("Add at least one bank statement PDF."); return; }
    setBusy(true); setErr("");
    try { const { deal_id } = await api<{ deal_id: string }>("/api/submit-deal", "POST", {}); const fin = await uploadAll(deal_id, items, set); setDone({ dealId: deal_id, name: fin.merchantName, status: fin.status, note: fin.note }); refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <>
    <p className="sp-t">Upload to submit a deal.</p><p className="sp-s">Upload the client application and bank statements together as PDF files.</p>
    <Drop title="Upload deal files" hint="Upload a client application PDF and one or more bank statement PDFs covering at least 3 consecutive months." busy={busy} onFiles={add} />
    <FileList items={items} set={set} setItems={setItems} busy={busy} locked={!!done} />
    {statements > 0 && statements < 3 && !done && <p className="sp-warn">Only {statements} bank statement{statements === 1 ? "" : "s"} added. Underwriting works best with at least 3 consecutive months.</p>}
    {err && <p className="sp-err">{err}</p>}{done && <DoneBox d={done} onClose={onClose} />}
    <p className="sp-fine">After submission, the deal goes directly into processing. If anything is missing or needs review, it will move to ISO review automatically.</p>
    <div className="sp-foot"><button className="sp-close" onClick={onClose} disabled={busy}>Close</button>{!done && <button className="sp-sub" onClick={submit} disabled={busy || !items.length}>{busy ? "Submitting…" : "Submit"}</button>}</div></>;
}

/* ---------------- Form tab ---------------- */
interface Ap { first_name: string; last_name: string; email: string; phone: string; role: string; dob: string; own: string; credit: string; tax: string; street: string; city: string; state: string; zip: string; country: string; open: boolean }
const blankAp = (): Ap => ({ first_name: "", last_name: "", email: "", phone: "", role: "", dob: "", own: "", credit: "", tax: "", street: "", city: "", state: "", zip: "", country: "United States", open: true });
const Field = ({ label, req, children, wide }: { label: string; req?: boolean; children: ReactNode; wide?: boolean }) => <label className={`ff${wide ? " wide" : ""}`}><span>{label}{req && <em>*</em>}</span>{children}</label>;
const Sect = ({ children }: { children: ReactNode }) => <div className="fs"><span>{children}</span><i /></div>;

function FormTab({ onClose, refresh }: { onClose: () => void; refresh: () => void }) {
  const [m, setM] = useState({ trade: "", legal: "", entity: "", inc: "", industry: "", tax: "", itin: false, phone: "", email: "", website: "", street: "", city: "", state: "", zip: "", country: "United States", home: "" });
  const [aps, setAps] = useState<Ap[]>([blankAp()]);
  const { items, setItems, add, set, err, setErr } = useItems(); const [busy, setBusy] = useState(false), [done, setDone] = useState<Done | null>(null);
  const M = (k: keyof typeof m) => ({ value: m[k] as string, onChange: (e: { target: { value: string } }) => setM({ ...m, [k]: e.target.value }) });
  const A = (i: number, k: keyof Ap) => ({ value: aps[i][k] as string, onChange: (e: { target: { value: string } }) => setAps((l) => l.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))) });
  const stateOpts = <><option value="">State/region</option>{US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</>;
  async function submit() {
    const miss: string[] = [];
    for (const [k, v] of [["Trade name", m.trade], ["Legal name", m.legal], ["Type of entity", m.entity], ["Incorporation date", m.inc], ["Industry", m.industry], ["Business tax ID", m.tax], ["Street address", m.street], ["City", m.city], ["State", m.state], ["ZIP code", m.zip], ["Home based", m.home]] as const) if (!v.trim()) miss.push(k);
    aps.forEach((a, i) => { for (const [k, v] of [["First name", a.first_name], ["Last name", a.last_name], ["Date of birth", a.dob], ["Ownership %", a.own], ["Credit score", a.credit], ["Personal tax ID", a.tax], ["Street address", a.street], ["City", a.city], ["State", a.state], ["ZIP code", a.zip]] as const) if (!v.trim()) miss.push(`Applicant ${i + 1}: ${k}`); });
    if (!items.some((x) => x.kind === "statement")) miss.push("Bank statements");
    if (miss.length) { setErr(`Required: ${miss.slice(0, 6).join(", ")}${miss.length > 6 ? ` and ${miss.length - 6} more` : ""}.`); return; }
    setBusy(true); setErr("");
    try {
      const { deal_id } = await api<{ deal_id: string }>("/api/submit-deal/form", "POST", {
        legal_name: m.legal, trade_name: m.trade, entity_type: m.entity, incorporation_date: m.inc, industry: m.industry, tax_id_last4: last4(m.tax), phone: m.phone, email: m.email, website: m.website,
        street: m.street, city: m.city, state: m.state, zip: m.zip, country: m.country, home_based: m.home,
        applicants: aps.map((a) => ({ first_name: a.first_name, last_name: a.last_name, email: a.email, phone: a.phone, role: a.role, date_of_birth: a.dob, ownership_pct: a.own, credit_score: a.credit, tax_id_last4: last4(a.tax), street_address: a.street, city: a.city, state: a.state, zip: a.zip, country: a.country })),
      });
      const fin = await uploadAll(deal_id, items, set); setDone({ dealId: deal_id, name: m.legal, status: fin.status, note: fin.note }); refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <>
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
    <Sect>APPLICANTS</Sect>
    <div className="fadd"><button className="sp-add sm" disabled={aps.length >= 10} onClick={() => setAps([...aps, blankAp()])}>Add applicant ({aps.length}/10)</button></div>
    {aps.map((a, i) => <div className="ap" key={i}><div className="aph"><b>Applicant {i + 1}</b><span>{aps.length > 1 && <button aria-label="Remove applicant" onClick={() => setAps(aps.filter((_, j) => j !== i))}>🗑</button>}<button aria-label="Collapse" onClick={() => setAps(aps.map((x, j) => (j === i ? { ...x, open: !x.open } : x)))}>{a.open ? "⌃" : "⌄"}</button></span></div>
      {a.open && <div className="fg">
        <Field label="First name" req><input {...A(i, "first_name")} /></Field><Field label="Last name" req><input {...A(i, "last_name")} /></Field>
        <Field label="Email" wide><input type="email" {...A(i, "email")} /></Field><Field label="Phone" wide><input type="tel" {...A(i, "phone")} /></Field>
        <Field label="Role"><select {...A(i, "role")}><option value="" />{ROLES.map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Date of birth" req><input type="date" {...A(i, "dob")} /></Field>
        <Field label="Ownership %" req><input type="number" min="0" max="100" {...A(i, "own")} /></Field><Field label="Credit score" req><input type="number" min="300" max="850" {...A(i, "credit")} /></Field>
        <Field label="Personal tax ID (SSN / ITIN)" req wide><input inputMode="numeric" autoComplete="off" {...A(i, "tax")} /></Field>
        <Field label="Street address" req wide><input {...A(i, "street")} /></Field>
        <Field label="City" req><input {...A(i, "city")} /></Field><Field label="State/region" req><select {...A(i, "state")}>{stateOpts}</select></Field>
        <Field label="ZIP Code" req><input {...A(i, "zip")} /></Field><Field label="Country" req><select {...A(i, "country")}><option>United States</option><option>Canada</option></select></Field></div>}</div>)}
    <Sect>BANK STATEMENTS</Sect>
    <Drop title="Upload bank statements" hint="Upload one or more bank statement PDFs covering at least 3 consecutive months." busy={busy} onFiles={(f) => add(f)} />
    <FileList items={items} set={set} setItems={setItems} busy={busy} locked={!!done} />
    <p className="sp-fine">Only the last four digits of tax IDs are kept. The full number is never sent or saved.</p>
    {err && <p className="sp-err">{err}</p>}{done && <DoneBox d={done} onClose={onClose} />}
    <div className="sp-foot"><button className="sp-close" onClick={onClose} disabled={busy}>Close</button>{!done && <button className="sp-sub" onClick={submit} disabled={busy}>{busy ? "Submitting…" : "Submit"}</button>}</div></>;
}

/* ---------------- Bulk tab ---------------- */
interface Folder { name: string; items: Item[]; state: "ready" | "working" | "done" | "failed"; msg: string; dealId?: string; sel: boolean }
const relPath = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
function group(files: { path: string; file: File }[]): Folder[] {
  const depth = Math.max(0, ...files.map((f) => f.path.split("/").length));
  const g = new Map<string, Item[]>();
  for (const { path, file } of files) { const seg = path.split("/"); const name = seg.length < 2 ? "Loose files" : depth >= 3 && seg.length >= 3 ? seg[1] : seg[0]; g.set(name, [...(g.get(name) ?? []), { file, kind: guess(file.name), state: "ready", msg: "" }]); }
  return [...g.entries()].map(([name, items]) => ({ name, items, state: "ready" as const, msg: "", sel: true }));
}

function BulkTab({ refresh }: { refresh: () => void }) {
  const [folders, setFolders] = useState<Folder[]>([]), [q, setQ] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [menu, setMenu] = useState(false), [cfg, setCfg] = useState(false), [req3, setReq3] = useState(false);
  const fRef = useRef<HTMLInputElement>(null), pRef = useRef<HTMLInputElement>(null), zRef = useRef<HTMLInputElement>(null);
  async function take(list: File[]) {
    const bad: string[] = [], files: { path: string; file: File }[] = [];
    for (const f of list) {
      if (/\.zip$/i.test(f.name)) {
        try { const u = unzipSync(new Uint8Array(await f.arrayBuffer())); for (const [p, data] of Object.entries(u)) { if (p.startsWith("__MACOSX") || p.endsWith("/")) continue; if (/\.pdf$/i.test(p)) files.push({ path: p, file: new File([data as BlobPart], p.split("/").pop()!, { type: "application/pdf" }) }); } }
        catch { bad.push(`${f.name} could not be read as a ZIP`); }
      } else if (isPdf(f)) files.push({ path: relPath(f), file: f }); else if (!f.name.startsWith(".")) bad.push(`${f.name} was skipped (not a PDF)`);
    }
    const big = files.filter((x) => x.file.size > MAX); for (const b of big) bad.push(`${b.file.name} is over 22 MB`);
    setErr(bad.slice(0, 3).join(". ")); const next = group(files.filter((x) => x.file.size <= MAX));
    setFolders((cur) => { const m = new Map(cur.map((f) => [f.name, f])); for (const n of next) { const o = m.get(n.name); m.set(n.name, o ? { ...o, items: [...o.items, ...n.items.filter((i) => !o.items.some((x) => x.file.name === i.file.name && x.file.size === i.file.size))] } : n); } return [...m.values()]; });
  }
  const shown = folders.filter((f) => f.name.toLowerCase().includes(q.toLowerCase())), sel = folders.filter((f) => f.sel);
  const upd = (name: string, p: Partial<Folder>) => setFolders((l) => l.map((f) => (f.name === name ? { ...f, ...p } : f)));
  async function process() {
    setBusy(true); setErr("");
    for (const f of sel) {
      if (f.state === "done") continue;
      const st = f.items.filter((i) => i.kind === "statement").length;
      if (!st || (req3 && st < 3)) { upd(f.name, { state: "failed", msg: !st ? "No bank statements" : `Only ${st} statement(s); 3 required by settings` }); continue; }
      upd(f.name, { state: "working", msg: "Creating deal…" });
      try {
        const { deal_id } = await api<{ deal_id: string }>("/api/submit-deal", "POST", {});
        const set = (i: number, p: Partial<Item>) => setFolders((l) => l.map((x) => (x.name === f.name ? { ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...p } : it)), msg: `File ${i + 1} of ${x.items.length}: ${p.msg ?? "…"}` } : x)));
        const fin = await uploadAll(deal_id, f.items, set);
        upd(f.name, { state: "done", dealId: deal_id, msg: `${fin.merchantName} · ${fin.status}` });
      } catch (e) { upd(f.name, { state: "failed", msg: e instanceof Error ? e.message : String(e) }); }
    }
    setBusy(false); refresh();
  }
  const total = folders.reduce((a, f) => a + f.items.length, 0);
  return <div className="bulk">
    <div className="bl">
      <p className="sp-t">Upload multiple deals at once.</p><p className="sp-s">Keep each merchant&apos;s application and bank statements in a separate folder.</p>
      <div className="bmenu"><button className="bup" disabled={busy} onClick={() => setMenu(!menu)}>⤒ Upload ▾</button>
        {menu && <div className="bpop"><button onClick={() => { setMenu(false); fRef.current?.click(); }}>Folder</button><button onClick={() => { setMenu(false); pRef.current?.click(); }}>PDF files</button><button onClick={() => { setMenu(false); zRef.current?.click(); }}>ZIP file</button></div>}</div>
      <input ref={fRef} type="file" hidden multiple {...({ webkitdirectory: "" } as object)} onChange={(e) => { if (e.target.files) void take([...e.target.files]); e.target.value = ""; }} />
      <input ref={pRef} type="file" hidden multiple accept="application/pdf" onChange={(e) => { if (e.target.files) void take([...e.target.files]); e.target.value = ""; }} />
      <input ref={zRef} type="file" hidden accept=".zip,application/zip" onChange={(e) => { if (e.target.files) void take([...e.target.files]); e.target.value = ""; }} />
      <p className="sp-s" style={{ marginTop: 14 }}>Or drop folders, PDFs, or ZIP files anywhere over the folder list.</p>
      <div className="bcount"><b>{sel.length} folder{sel.length === 1 ? "" : "s"} selected</b><span>{total} files</span></div>
      <button className="bproc" disabled={busy || !sel.length} onClick={process}>▷ {busy ? "Processing…" : "Process selected"}<em>{sel.length}</em></button>
      <button className="bdel" disabled={busy || !sel.length} onClick={() => setFolders((l) => l.filter((f) => !f.sel))}>🗑 Delete selected</button>
      <button className="bset" onClick={() => setCfg(!cfg)}>⚙ Bulk deal settings</button>
      {cfg && <label className="bcfg"><input type="checkbox" checked={req3} onChange={(e) => setReq3(e.target.checked)} /> Require at least 3 bank statements per folder</label>}
      {err && <p className="sp-err">{err}</p>}</div>
    <div className="br" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) void take([...e.dataTransfer.files]); }}>
      <h3>Bulk deals</h3><input className="bsearch" placeholder="Search folders..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="bwork"><h4>Workspace folders</h4><p>Drag files anywhere into this workspace. Use the Upload menu for folders and ZIP files.</p>
        <div className="bt"><table><thead><tr><th><input type="checkbox" checked={!!folders.length && folders.every((f) => f.sel)} onChange={(e) => setFolders((l) => l.map((f) => ({ ...f, sel: e.target.checked })))} aria-label="Select all" /></th><th>FOLDER ▴</th><th>FILES</th><th>STATUS</th></tr></thead><tbody>
          {shown.map((f) => <tr key={f.name}><td><input type="checkbox" checked={f.sel} onChange={(e) => upd(f.name, { sel: e.target.checked })} aria-label={`Select ${f.name}`} /></td><td><b>{f.name}</b><small>{f.items.filter((i) => i.kind === "statement").length} statement(s) · {f.items.filter((i) => i.kind === "application").length} application(s)</small></td><td>{f.items.length}</td>
            <td className={f.state}>{f.state === "ready" ? "Ready" : f.state === "working" ? "Processing…" : f.state === "done" ? "Done" : "Failed"}{f.msg && <small>{f.msg}</small>}{f.dealId && <Link href={`/deals/${f.dealId}`}>View deal ›</Link>}</td></tr>)}</tbody></table>
          {!shown.length && <div className="bempty2">{folders.length ? "No folders match your search" : "No folders yet. Upload a folder, PDFs or a ZIP."}</div>}</div></div></div></div>;
}

/** Slide-over for "Submit deal": File, Form and Bulk tabs. */
export function SubmitPanel() {
  const [open, setOpen] = useState(false), [tab, setTab] = useState<"file" | "form" | "bulk">("file"), [key, setKey] = useState(0);
  const router = useRouter();
  useEffect(() => { const h = () => setOpen(true); window.addEventListener(OPEN_SUBMIT, h); return () => window.removeEventListener(OPEN_SUBMIT, h); }, []);
  if (!open) return null;
  const close = () => { setOpen(false); setKey((k) => k + 1); };
  const TabBtn = ({ id, label, icon }: { id: typeof tab; label: string; icon: string }) => <button className={tab === id ? "on" : ""} onClick={() => setTab(id)}><span>{icon}</span>{label}</button>;
  return <><div className="sp-scrim" onClick={close} /><aside className={`sp${tab === "bulk" ? " wide" : ""}`} role="dialog" aria-label="Submit deal">
    <div className="sp-main"><button className="sp-x" onClick={close} aria-label="Close">✕</button><h2>Submit deal</h2>
      <div className="sp-tabs"><TabBtn id="file" label="File" icon="⤒" /><TabBtn id="form" label="Form" icon="▤" /><TabBtn id="bulk" label="Bulk" icon="▣" /></div>
      <div key={`${tab}${key}`} className="sp-body">{tab === "file" ? <FileTab onClose={close} refresh={() => router.refresh()} /> : tab === "form" ? <FormTab onClose={close} refresh={() => router.refresh()} /> : <BulkTab refresh={() => router.refresh()} />}</div></div>
  </aside></>;
}
