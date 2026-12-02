"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./client";

type Kind = "application" | "statement";
interface Item { file: File; kind: Kind; state: "ready" | "working" | "done" | "failed"; msg: string }
const MAX = 22 * 1024 * 1024;
const guess = (n: string): Kind => (/appl|app[_\- ]|form/i.test(n) ? "application" : "statement");
export const OPEN_SUBMIT = "open-submit-deal";

/** Left slide-over for "Submit deal". File upload only: a client application and bank statement PDFs. */
export function SubmitPanel() {
  const [open, setOpen] = useState(false), [items, setItems] = useState<Item[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState<{ dealId: string; name: string; status: string; note: string } | null>(null), [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  useEffect(() => { const h = () => setOpen(true); window.addEventListener(OPEN_SUBMIT, h); return () => window.removeEventListener(OPEN_SUBMIT, h); }, []);
  const add = (list: FileList | File[]) => {
    const bad: string[] = [], ok: Item[] = [];
    for (const f of [...list]) { if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") bad.push(`${f.name} is not a PDF`); else if (f.size > MAX) bad.push(`${f.name} is over 22 MB`); else ok.push({ file: f, kind: guess(f.name), state: "ready", msg: "" }); }
    setErr(bad.join(". ")); setItems((l) => [...l, ...ok.filter((n) => !l.some((x) => x.file.name === n.file.name && x.file.size === n.file.size))]);
  };
  const set = (i: number, p: Partial<Item>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const close = () => { if (busy) return; setOpen(false); if (done) { setItems([]); setDone(null); } };
  const statements = items.filter((i) => i.kind === "statement").length;

  async function submit() {
    if (!statements) { setErr("Add at least one bank statement PDF."); return; }
    setBusy(true); setErr("");
    try {
      const { deal_id } = await api<{ deal_id: string }>("/api/submit-deal", "POST", {});
      for (let i = 0; i < items.length; i++) {
        set(i, { state: "working", msg: items[i].kind === "statement" ? "Uploading and reading…" : "Uploading…" });
        try {
          const form = new FormData(); form.set("file", items[i].file);
          if (items[i].kind === "statement") { const r = await api<{ added: number; reconciliation: string; duplicate: boolean }>(`/api/deals/${encodeURIComponent(deal_id)}/statements`, "POST", form); set(i, { state: "done", msg: r.duplicate ? "Already uploaded" : `${r.added} transactions · reconciliation ${r.reconciliation}` }); }
          else { await api(`/api/deals/${encodeURIComponent(deal_id)}/documents`, "POST", form); set(i, { state: "done", msg: "Stored with the deal" }); }
        } catch (e) { set(i, { state: "failed", msg: e instanceof Error ? e.message : String(e) }); }
      }
      const fin = await api<{ merchantName: string; status: string; note: string }>("/api/submit-deal", "PATCH", { dealId: deal_id });
      setDone({ dealId: deal_id, name: fin.merchantName, status: fin.status, note: fin.note }); router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (!open) return null;
  return <><div className="sp-scrim" onClick={close} /><aside className="sp" role="dialog" aria-label="Submit deal">
    <button className="sp-x" onClick={close} aria-label="Close">✕</button>
    <h2>Submit deal</h2>
    <div className="sp-tab"><span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h8l4 4v14H7z" /><path d="M13 17v-5M10.5 14.5L13 12l2.5 2.5" /></svg>File</span></div>
    <p className="sp-t">Upload to submit a deal.</p><p className="sp-s">Upload the client application and bank statements together as PDF files.</p>
    <div className={`sp-drop${drag ? " drag" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) add(e.dataTransfer.files); }}>
      <span className="sp-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18M12 12v7M9.5 14.5L12 12l2.5 2.5" /></svg></span>
      <b>Upload deal files <em>*</em></b><span>Upload a client application PDF and one or more bank statement PDFs covering at least 3 consecutive months.</span>
      <small>PDF only · 22 MB per file</small>
      <input ref={input} type="file" accept="application/pdf" multiple hidden onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      <button className="sp-add" disabled={busy} onClick={() => input.current?.click()}>Add Files</button></div>
    {!!items.length && <ul className="sp-list">{items.map((it, i) => <li key={i} className={it.state}><div><b>{it.file.name}</b><small>{(it.file.size / 1048576).toFixed(1)} MB{it.msg ? ` · ${it.msg}` : ""}</small></div>
      <select value={it.kind} disabled={busy} onChange={(e) => set(i, { kind: e.target.value as Kind })} aria-label="File type"><option value="statement">Bank statement</option><option value="application">Application</option></select>
      {!busy && !done && <button aria-label="Remove" onClick={() => setItems((l) => l.filter((_, j) => j !== i))}>✕</button>}</li>)}</ul>}
    {statements > 0 && statements < 3 && !done && <p className="sp-warn">Only {statements} bank statement{statements === 1 ? "" : "s"} added. Underwriting works best with at least 3 consecutive months.</p>}
    {err && <p className="sp-err">{err}</p>}
    {done && <div className="sp-ok"><b>Deal submitted</b><span>{done.name} · status {done.status}</span>{done.note && <span>{done.note}</span>}<Link href={`/deals/${done.dealId}`} onClick={() => { setOpen(false); setItems([]); setDone(null); }}>View deal ›</Link></div>}
    <p className="sp-fine">After submission, the deal goes directly into processing. If anything is missing or needs review, it will move to ISO review automatically.</p>
    <div className="sp-foot"><button className="sp-close" onClick={close} disabled={busy}>Close</button>{!done && <button className="sp-sub" onClick={submit} disabled={busy || !items.length}>{busy ? "Submitting…" : "Submit"}</button>}</div>
  </aside></>;
}
