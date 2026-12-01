"use client";
import { api, useAction } from "./client";
import { useState } from "react";

export function ActionButton({ url, method = "POST", body, label, primary }: { url: string; method?: string; body?: unknown; label: string; primary?: boolean }) {
  const { run, busy, error } = useAction();
  const [done, setDone] = useState("");
  return <span><button className={`btn ${primary ? "pri" : ""}`} disabled={busy} onClick={() => run(async () => { setDone(""); const r = await api(url, method, body); setDone("changes" in r ? ((r.changes as string[]).join("; ") || "Nothing to change") : "Saved"); })}>{busy ? "Working…" : label}</button>{error ? <span className="bad m ml-2">{error}</span> : done && <span className="m ml-2">{done}</span>}</span>;
}
export function StatusSelect({ url, value, options, extra, field = "status" }: { url: string; value: string; options: readonly string[]; extra: Record<string, string>; field?: string }) {
  const { run, busy, error } = useAction();
  return <span><select className="input" aria-label={field} disabled={busy} value={value} onChange={(e) => run(() => api(url, "PATCH", { ...extra, [field]: e.target.value }))}>{[...new Set([value, ...options])].map((o) => <option key={o} value={o} disabled={!options.includes(o)}>{o}</option>)}</select>{error && <div className="bad m">{error}</div>}</span>;
}
