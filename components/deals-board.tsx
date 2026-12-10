"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import { DeleteDeal } from "./delete-deal";

const TYPE = "text/deal";
export interface DealCard { id: string; name: string; state: string; owner: string; closed: boolean; days: number | null; stage: string; updatedAt: string }
export interface DealColumn { key: string; label: string; dot: string }

/** The Deals board. Drag a card onto another column: it moves at once, shows a loader while saving, and goes back if saving fails. */
export function DealsBoard({ columns, cards }: { columns: DealColumn[]; cards: DealCard[] }) {
  const { run, error } = useAction(), router = useRouter(), [, startTransition] = useTransition();
  const [moving, setMoving] = useState<{ id: string; to: string } | null>(null), [over, setOver] = useState(""), [drag, setDrag] = useState("");
  const move = async (id: string, to: string) => {
    const c = cards.find((x) => x.id === id), col = columns.find((x) => x.key === to);
    if (!c || !col || moving || c.stage === to) return;
    if ((to === "deal won" || to === "deal lost") && !confirm(`Mark ${c.name} as "${col.label}"?`)) return;
    setMoving({ id, to });
    const ok = await run(() => api(`/api/deals/${encodeURIComponent(id)}`, "PATCH", { status: to, expectedUpdatedAt: c.updatedAt }));
    if (ok) startTransition(() => { router.refresh(); setMoving(null); }); else setMoving(null);
  };
  const at = (c: DealCard) => (moving?.id === c.id ? moving.to : c.stage);
  return <>{error && <p className="cb-msg err">Could not move the deal: {error}</p>}
    <div className="board">{columns.map((st) => { const col = cards.filter((c) => at(c) === st.key); return <div className={`bcol${over === st.key ? " over" : ""}`} key={st.key}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(TYPE)) { e.preventDefault(); setOver(st.key); } }} onDragLeave={() => setOver("")}
      onDrop={(e) => { e.preventDefault(); setOver(""); setDrag(""); const id = e.dataTransfer.getData(TYPE); if (id) move(id, st.key); }}>
      <div className="bhead"><span><i style={{ background: st.dot }} />{st.label}</span><em>{col.length}</em></div>
      {col.length ? col.map((d) => { const busy = moving?.id === d.id; return <div className={`bwrap${busy ? " saving" : ""}${drag === d.id ? " dragging" : ""}`} key={d.id} aria-busy={busy} draggable={!moving}
        onDragStart={(e) => { e.dataTransfer.setData(TYPE, d.id); e.dataTransfer.effectAllowed = "move"; setDrag(d.id); }} onDragEnd={() => { setDrag(""); setOver(""); }}>
        <Link href={`/deals/${d.id}`} className="bcard" draggable={false}>
          {busy && <div className="cb-load"><i className="spin" /> Updating…</div>}
          <div className="bm"><span className="av">{d.name.charAt(0)}</span><span><small>Merchant</small><b>{d.name}</b><small>{d.state || "—"}</small></span></div>
          <div className="btags">{d.owner && <span className="tag">{d.owner}</span>}{!d.closed && <span className="tag act">Action required</span>}</div>
          <div className="bdays">{d.days === null ? "—" : `${d.days} day${d.days === 1 ? "" : "s"} in this stage`}</div></Link><DeleteDeal id={d.id} name={d.name} /></div>; })
        : <div className="bempty"><b>No deals</b><span>Nothing currently matches this stage.</span></div>}
    </div>; })}</div></>;
}
