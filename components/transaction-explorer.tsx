"use client";
import { useMemo, useState } from "react";
import type { Statement, Transaction } from "@/types";
import { CATEGORIES, LABEL, REVENUE_KEYS, allowedFor, type CategoryKey } from "@/lib/transactions/categories";
import { effectiveCategory, isEdited } from "@/lib/transactions/classify";
import { fmt, fmtDate, fmtSigned, sum } from "@/lib/money";
import { toCsv } from "@/lib/transactions/csv";
import { endOfDay, type Reconciliation } from "@/lib/reconciliation/reconcile";
import { api, useAction } from "./client";
import { Cards } from "./ui";
import { ReconciliationView } from "./reconciliation-view";

export interface StatementView { statement: Statement; result: Reconciliation; account: string; bankAverage: number | null; warnings: string[] }
const PAGE = 50;
const monthName = (d: string) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "Unknown period");

export function TransactionExplorer({ views, transactions, initialTab = "T" }: { views: StatementView[]; transactions: Transaction[]; initialTab?: "T" | "R" }) {
  const [sid, setSid] = useState(views[0]?.statement.statement_id ?? "");
  const [tab, setTab] = useState(initialTab);
  const [q, setQ] = useState(""), [off, setOff] = useState<Set<CategoryKey>>(new Set()), [reviewOnly, setReviewOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE), [open, setOpen] = useState<Set<string>>(new Set()), [checked, setChecked] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState("");
  const { run, busy, error } = useAction();
  const view = views.find((v) => v.statement.statement_id === sid) ?? views[0];

  const rows = useMemo(() => transactions.filter((t) => t.statement_id === view?.statement.statement_id).sort((x, y) =>
    y.date.localeCompare(x.date) || Number(y.amount > 0) - Number(x.amount > 0) || (x.amount > 0 ? y.amount - x.amount : Math.abs(x.amount) - Math.abs(y.amount))), [transactions, view]);
  const eod = useMemo(() => (view?.statement.opening_balance == null ? {} : endOfDay(view.statement.opening_balance, rows)), [rows, view]);
  if (!view) return <div className="empty">No statements yet. Upload a PDF on the deal page.</div>;
  const s = view.statement, r = view.result;

  const counts = new Map<CategoryKey, number>();
  for (const t of rows) { const c = effectiveCategory(t); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const needle = q.trim().toLowerCase(), num = needle.replace(/[$,+−-]/g, "");
  const filtered = rows.filter((t) => {
    const c = effectiveCategory(t);
    if (off.has(c) || (reviewOnly && !t.review_flag)) return false;
    if (!needle) return true;
    return t.description.toLowerCase().includes(needle) || LABEL[c].toLowerCase().includes(needle) || (!!num && /^[\d.]+$/.test(num) && Math.abs(t.amount).toFixed(2).includes(num));
  });
  const shown = filtered.slice(0, limit);
  const by = (f: (c: CategoryKey, t: Transaction) => boolean) => rows.filter((t) => f(effectiveCategory(t), t));
  const revenue = by((c, t) => t.amount > 0 && REVENUE_KEYS.includes(c));
  const selected = rows.filter((t) => checked.has(t.tx_id));
  const bulkOptions = CATEGORIES.filter(([k]) => selected.every((t) => allowedFor(t.amount).includes(k)));
  const save = (list: Transaction[], category: CategoryKey | null) => run(async () => {
    await api("/api/transactions", "PATCH", { items: list.map((t) => ({ txId: t.tx_id, expected: t.classification })), category });
    setChecked(new Set());
  });
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (!n.delete(v)) n.add(v); return n; };
  const pick = (id: string) => { setSid(id); setLimit(PAGE); setOpen(new Set()); setChecked(new Set()); };
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([toCsv(filtered)], { type: "text/csv" })); a.download = `${s.statement_id}.csv`; a.click(); URL.revokeObjectURL(a.href); };

  return (
    <div>
      <div className="seg" role="tablist">{views.map((v) => <button key={v.statement.statement_id} className={v === view ? "on" : ""} onClick={() => pick(v.statement.statement_id)}>{monthName(v.statement.period_end)}{views.filter((x) => x.statement.period_end === v.statement.period_end).length > 1 ? ` ${v.account}` : ""} ({transactions.filter((t) => t.statement_id === v.statement.statement_id).length})</button>)}</div>
      <div className="m mt-2">{view.account} · {fmtDate(s.period_start)} – {fmtDate(s.period_end)} · source: {s.drive_file_id ? <a className="link" href={`/api/statements/${s.statement_id}/pdf`} target="_blank">{s.pdf_filename}</a> : `${s.pdf_filename} (PDF not stored)`}</div>
      <Cards items={[
        ["True revenue", fmt(sum(revenue.map((t) => t.amount))), `${revenue.length} deposits included`],
        ["Total debits", fmt(r.totalDebits), `${r.debitCount} debits`],
        ["Starting balance", fmt(s.opening_balance), "per statement"],
        ["Ending balance", fmt(s.closing_balance), "per statement"],
        ["Net change", r.netChange === null ? "—" : fmtSigned(r.netChange), "ending − starting"],
        ["Excluded / position", `${fmt(sum(by((c, t) => t.amount > 0 && !REVENUE_KEYS.includes(c)).map((t) => t.amount)))} / ${fmt(sum(by((c) => c === "funding_payment").map((t) => -t.amount)))}`, "excluded credits / funding payments"],
      ]} />
      <div className="tabs">
        <button className={tab === "T" ? "on" : ""} onClick={() => setTab("T")}>Transactions<span className="badge">{rows.length}</span></button>
        <button className={tab === "R" ? "on" : ""} onClick={() => setTab("R")}>Reconciliation<span className={`badge ${r.status === "PASS" ? "good" : r.status === "FAIL" ? "bad" : "warn"}`}>{r.status.toLowerCase()}</span></button>
      </div>
      {error && <div className="err">{error}</div>}
      {tab === "R" ? <ReconciliationView view={view} /> : <>
        <div className="bar">
          <input type="search" className="input flex-1 !min-w-[200px]" placeholder="Search title, category or amount" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
          <details className="relative"><summary className="btn list-none">{off.size ? `${counts.size - [...off].filter((k) => counts.has(k)).length} types` : "All types"} ▾</summary>
            <div className="panel absolute right-0 z-10 min-w-[260px] mt-1 shadow-lg">{CATEGORIES.filter(([k]) => counts.has(k)).map(([k, l]) => <label key={k} className="flex gap-2 py-1"><input type="checkbox" checked={!off.has(k)} onChange={() => { setOff(toggle(off, k)); setLimit(PAGE); }} />{l}<span className="m ml-auto">{counts.get(k)}</span></label>)}</div>
          </details>
          <label className="flex gap-2 items-center"><input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} />Needs review</label>
          <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(toCsv(filtered)); setCopied(`Copied ${filtered.length} rows`); } catch { setCopied("Copy blocked"); } setTimeout(() => setCopied(""), 1800); }}>{copied || "Copy CSV"}</button>
          <button className="btn" onClick={download}>Download CSV</button>
        </div>
        {selected.length > 0 && <div className="sel"><b>{selected.length} selected</b>
          {selected.every((t) => t.amount > 0) && <><button className="btn" disabled={busy} onClick={() => save(selected, "excluded_credit")}>Exclude selected</button><button className="btn" disabled={busy} onClick={() => save(selected, "true_revenue")}>Include selected</button></>}
          <select className="input" value="" disabled={busy} aria-label="Classify selected" onChange={(e) => save(selected, e.target.value as CategoryKey)}><option value="">Classify as…</option>{bulkOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="btn" onClick={() => setChecked(new Set())}>Clear</button></div>}
        <div className="bar justify-between">
          <label className="m flex gap-2"><input type="checkbox" checked={filtered.length > 0 && filtered.every((t) => checked.has(t.tx_id))} onChange={(e) => setChecked(e.target.checked ? new Set(filtered.map((t) => t.tx_id)) : new Set())} />Select all shown by filter</label>
          <span className="m">{busy ? "Saving… " : ""}{filtered.length} transaction{filtered.length === 1 ? "" : "s"}{filtered.length !== rows.length ? ` (of ${rows.length})` : ""}</span>
        </div>
        {!shown.length && <div className="empty">No transactions match.</div>}
        {shown.map((t) => { const c = effectiveCategory(t), isOpen = open.has(t.tx_id); return (
          <div className="row" key={t.tx_id}>
            <div className="rh" onClick={() => setOpen(toggle(open, t.tx_id))}>
              <input type="checkbox" aria-label={`Select ${t.description}`} checked={checked.has(t.tx_id)} onClick={(e) => e.stopPropagation()} onChange={() => setChecked(toggle(checked, t.tx_id))} />
              <div><button className="font-semibold break-words text-left" aria-expanded={isOpen}>{t.description}</button>{t.review_flag && <span className="chip">Review</span>}{isEdited(t) && <span className="chip ed">Edited</span>}<div className="m">{view.account} · {fmtDate(t.date)} · {t.category}</div></div>
              <div><div className={`amt ${t.amount > 0 ? "good" : ""}`}>{fmtSigned(t.amount)}</div><div className="m text-right">{LABEL[c]}</div></div>
              <div className="m">{isOpen ? "⌃" : "⌄"}</div>
            </div>
            {isOpen && <div className="detail">
              <div className="grid-d">{([["Date", fmtDate(t.date)], ["Direction", t.direction], ["Account", view.account], ["End-of-day balance", fmt(eod[t.date] ?? null)], ["Running balance", fmt(t.running_balance)], ["PDF section", t.pdf_section || "—"], ["PDF page", t.pdf_page ?? "—"], ["Check number", t.check_number || "—"], ["Category (suggested)", t.category], ["Original classification", t.original_classification], ["Extraction confidence", t.extraction_confidence || "—"], ["Transaction ID", t.tx_id]] as const).map(([k, v]) => <div key={k}><div className="k">{k}</div>{v}</div>)}</div>
              <div className="m mb-2">Source line: {t.source_text || "—"}</div>
              {t.review_flag && <div className="warn m mb-2">⚠ {t.review_flag}</div>}
              <div className="bar"><label className="m">Classification</label>
                <select className="input" value={c} disabled={busy} aria-label="Classification" onChange={(e) => save([t], e.target.value as CategoryKey)}>{allowedFor(t.amount).map((k) => <option key={k} value={k}>{LABEL[k]}</option>)}</select>
                {isEdited(t) && <button className="btn" disabled={busy} onClick={() => save([t], null)}>Reset to original</button>}
                <span className="m">Statement: {s.pdf_filename}</span></div>
            </div>}
          </div>); })}
        {filtered.length > limit && <div className="text-center mt-2"><button className="btn" onClick={() => setLimit(limit + PAGE)}>Load {Math.min(PAGE, filtered.length - limit)} more (showing {shown.length})</button></div>}
      </>}
    </div>
  );
}
