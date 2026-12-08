"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import { STAGE_NAMES as NAMES, type Stage } from "@/lib/contracts-stages";

const ASK: Partial<Record<Stage, string>> = { done: "Mark both the merchant and the funder as signed?", funded: "Mark this deal as funded?", declined: "Mark this deal as declined by the funder?" };

const TYPE = "text/card";
export interface Column { key: Stage; title: string; hint: string; cards: { id: string; body: ReactNode }[] }

/** The contracts board. A moved card jumps to its new column at once, shows a loader while saving, and goes back if saving fails. */
export function Board({ columns }: { columns: Column[] }) {
  const { run, error } = useAction(), router = useRouter(), [, startTransition] = useTransition();
  const [moving, setMoving] = useState<{ id: string; to: Stage } | null>(null), [over, setOver] = useState("");
  const move = async (id: string, from: Stage, to: Stage) => {
    if (moving || from === to || (ASK[to] && !confirm(ASK[to]))) return;
    setMoving({ id, to });
    const ok = await run(() => api("/api/contracts/move", "POST", { submissionId: id, stage: to }));
    // the loader stays until the fresh data is on screen
    if (ok) startTransition(() => { router.refresh(); setMoving(null); }); else setMoving(null);
  };
  const all = columns.flatMap((c) => c.cards.map((card) => ({ ...card, from: c.key, at: moving?.id === card.id ? moving.to : c.key })));
  return <>{error && <p className="cb-msg err">Could not move the card: {error}</p>}
    <div className="cb-board">{columns.map((c, i) => { const list = all.filter((x) => x.at === c.key); return <section key={c.key} className={`cb-col${over === c.key ? " over" : ""}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(TYPE)) { e.preventDefault(); setOver(c.key); } }} onDragLeave={() => setOver("")}
      onDrop={(e) => { e.preventDefault(); setOver(""); const [id, from] = e.dataTransfer.getData(TYPE).split("|"); if (id) move(id, from as Stage, c.key); }}>
      <header><span className="cb-n">{i + 1}</span><div><b>{c.title}</b><small>{c.hint}</small></div><em>{list.length}</em></header>
      <div className="cb-cards">{list.length ? list.map((x) => { const busy = moving?.id === x.id; return <article key={x.id} className={`cb-c${busy ? " saving" : ""}`} aria-busy={busy} draggable={!moving} onDragStart={(e) => e.dataTransfer.setData(TYPE, `${x.id}|${x.from}`)}>
        {busy ? <div className="cb-load"><i className="spin" /> Updating…</div> : null}{x.body}
        <select className="cb-move" value={x.at} disabled={!!moving} aria-label="Move to" onChange={(e) => move(x.id, x.from, e.target.value as Stage)}>{Object.entries(NAMES).map(([k, n]) => <option key={k} value={k}>{k === x.at ? n : `Move to: ${n}`}</option>)}</select>
      </article>; }) : <div className="cb-empty">Nothing here</div>}</div>
    </section>; })}</div></>;
}
