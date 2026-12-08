"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";

const NAMES = { funder: "Sent to funder", replied: "Funder replied", merchant: "Sent to merchant", done: "Fully signed" } as const;
type Stage = keyof typeof NAMES;
const TYPE = "text/card";

function useMove() {
  const { run, error, busy } = useAction(), router = useRouter();
  const move = async (id: string, from: string, to: Stage) => {
    if (from === to || (to === "done" && !confirm("Mark both the merchant and the funder as signed?"))) return;
    if (await run(() => api("/api/contracts/move", "POST", { submissionId: id, stage: to }))) router.refresh();
  };
  return { move, error, busy };
}

/** A column that accepts a dragged card. */
export function DropColumn({ stage, children }: { stage: Stage; children: ReactNode }) {
  const { move, error, busy } = useMove(), [over, setOver] = useState(false);
  return <section className={`cb-col${over ? " over" : ""}${busy ? " busy" : ""}`} onDragOver={(e) => { if (e.dataTransfer.types.includes(TYPE)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
    onDrop={(e) => { e.preventDefault(); setOver(false); const [id, from] = e.dataTransfer.getData(TYPE).split("|"); if (id) move(id, from, stage); }}>
    {children}{busy && <p className="cb-msg">Moving…</p>}{error && <p className="cb-msg err">{error}</p>}</section>;
}

/** A card you can drag, with a "Move to" list for phones and keyboards. */
export function DragCard({ id, stage, children }: { id: string; stage: Stage; children: ReactNode }) {
  const { move, error, busy } = useMove();
  return <article className="cb-c" draggable onDragStart={(e) => e.dataTransfer.setData(TYPE, `${id}|${stage}`)}>{children}
    <select className="cb-move" value={stage} disabled={busy} aria-label="Move to" onChange={(e) => move(id, stage, e.target.value as Stage)}>{Object.entries(NAMES).map(([k, n]) => <option key={k} value={k}>{k === stage ? n : `Move to: ${n}`}</option>)}</select>
    {busy && <p className="cb-msg">Moving…</p>}{error && <p className="cb-msg err">{error}</p>}</article>;
}
