"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TxRow } from "@/lib/server/tx-rows";
import { AssignButton } from "./assign-button";

const PAGE = 50;

/** Transactions that expand in place and keep loading 50 more as you scroll, with a spinner. */
export function TxInfinite({ dealId, base, initial, total, stmt, q, ty }: { dealId: string; base: string; initial: TxRow[]; total: number; stmt?: string; q: string; ty: string }) {
  const [rows, setRows] = useState(initial), [loading, setLoading] = useState(false), [err, setErr] = useState("");
  const sentinel = useRef<HTMLDivElement>(null), busy = useRef(false);
  const done = rows.length >= total;
  const more = useCallback(async () => {
    if (busy.current || rows.length >= total) return;
    busy.current = true; setLoading(true); setErr("");
    try {
      const p = new URLSearchParams({ offset: String(rows.length), limit: String(PAGE), q, ty }); if (stmt) p.set("stmt", stmt);
      const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/transactions?${p}`), data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setRows((r) => [...r, ...(data.rows as TxRow[]).filter((x) => !r.some((y) => y.id === x.id))]);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { busy.current = false; setLoading(false); }
  }, [rows.length, total, dealId, stmt, q, ty]);
  useEffect(() => {
    const el = sentinel.current; if (!el || done || err) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) void more(); }, { rootMargin: "300px" });
    io.observe(el); return () => io.disconnect();
  }, [more, done, err]);
  return <div className="txl">
    {rows.map((t) => <details className="tx" key={t.id}><summary>
      <span className="tx-dot" /><span className="tx-ico">▤</span>
      <div className="tx-m"><b title={t.description}>{t.description}</b><small>{t.bank} · •••• {t.last4} · {t.date}</small></div>
      <div className="tx-a"><b className={t.credit ? "cr" : ""}>{t.amount}</b><small>{t.label}</small></div><i className="tx-ch">⌃</i></summary>
      <div className="tx-d">
        <div className="tx-g4"><div><small>DATE</small><b>{t.date}</b></div><div><small>DIRECTION</small><b>{t.credit ? "Credit" : "Debit"}</b></div><div><small>ACCOUNT</small><b>{t.bank} · •••• {t.last4}</b></div><div><small>BALANCE AFTER</small><b>{t.balanceAfter}</b></div></div>
        <div className="tx-c"><div><small>CLASSIFICATION</small><b>{t.label}</b>{t.flag ? <em>{t.flag}</em> : null}</div>{!t.credit && !t.zero && <AssignButton txId={t.id} expected={t.classification} assigned={t.assigned} />}</div>
        <div className="tx-s"><span className="tx-bank">▦</span><div><small>SOURCE STATEMENT</small><b>{t.statementLabel}</b></div><Link href={`${base}?stmt=${encodeURIComponent(t.statementId)}&stab=overview`}>Open statement ↗</Link></div>
      </div></details>)}
    {!done && <div ref={sentinel} className="tx-load">{loading ? <><span className="spin" />Loading more transactions…</> : err ? <button onClick={() => { setErr(""); void more(); }}>Couldn&apos;t load more. Retry</button> : <span className="m">Scroll for more</span>}</div>}
    {done && rows.length > PAGE && <div className="tx-end">All {total} transactions loaded</div>}
  </div>;
}
