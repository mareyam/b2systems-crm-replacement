"use client";
import { useState } from "react";
import { api, useAction } from "./client";

interface Item { file: File; state: string; detail: string[] }
export function Uploader({ dealId }: { dealId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const { run, busy, error } = useAction();
  const [reprocess, setReprocess] = useState(false);
  const set = (i: number, patch: Partial<Item>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const process = () => run(async () => {
    for (let i = 0; i < items.length; i++) {
      if (items[i].state === "completed") continue;
      set(i, { state: "uploading and extracting…", detail: [] });
      try {
        const form = new FormData(); form.set("file", items[i].file); form.set("reprocess", String(reprocess));
        const r = await api<{ duplicate: boolean; added: number; alreadyPresent: number; reconciliation: string; warnings: string[]; analysisError: string }>(`/api/deals/${encodeURIComponent(dealId)}/statements`, "POST", form);
        set(i, { state: r.duplicate ? "duplicate" : "completed", detail: [`${r.added} transactions added, ${r.alreadyPresent} already present. Reconciliation: ${r.reconciliation}.`, ...r.warnings, ...(r.analysisError ? [`Analysis not saved: ${r.analysisError}`] : [])] });
      } catch (e) { set(i, { state: "failed", detail: [e instanceof Error ? e.message : String(e)] }); }
    }
  });
  return (
    <section className="panel">
      <h3>Upload bank statements</h3>
      <p className="m mb-2">PDF only, up to 22 MB each. Scanned statements are read with OCR by the extraction model. Reprocessing a statement does not duplicate transactions.</p>
      <div className="bar">
        <input type="file" accept="application/pdf" multiple className="input" disabled={busy} onChange={(e) => setItems([...(e.target.files ?? [])].map((file) => ({ file, state: "ready", detail: [] })))} />
        <button className="btn pri" disabled={busy || !items.length} onClick={process}>{busy ? "Processing…" : "Process"}</button>
        <label className="m flex gap-2"><input type="checkbox" checked={reprocess} onChange={(e) => setReprocess(e.target.checked)} />Reprocess files already uploaded</label>
      </div>
      {items.map((x, i) => <div key={i} className="mb-2"><b>{x.file.name}</b> <span className={`badge ${x.state === "failed" ? "bad" : x.state === "completed" ? "good" : ""}`}>{x.state}</span>{x.detail.slice(0, 20).map((d, j) => <div key={j} className="m">{d}</div>)}</div>)}
      {error && <div className="err">{error}</div>}
    </section>
  );
}
