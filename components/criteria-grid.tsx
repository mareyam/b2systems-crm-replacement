"use client";
import { useState } from "react";
import { api, useAction } from "./client";

interface Props { lenders: { col: number; label: string; name: string; off: string }[]; rows: { row: number; label: string; cells: string[] }[] }

/** The Criteria table. Click a cell, type, click away: the change is saved to the Google Sheet. */
export function CriteriaGrid({ lenders, rows }: Props) {
  const { run, error } = useAction();
  const [vals, setVals] = useState<Record<string, string>>({}), [edit, setEdit] = useState(""), [state, setState] = useState<Record<string, string>>({});
  const key = (r: number, c: number) => `${r}:${c}`;
  const save = async (r: number, c: number, orig: string) => {
    const k = key(r, c), v = vals[k] ?? orig; setEdit("");
    if (v.trim() === orig.trim()) return;
    setState((s) => ({ ...s, [k]: "saving" }));
    const ok = await run(() => api("/api/criteria", "PATCH", { row: r, col: c + 1, value: v }));
    setState((s) => ({ ...s, [k]: ok ? "saved" : "error" }));
  };
  return <>
    {error && <div className="err" style={{ marginBottom: 8 }}>{error}</div>}
    <div className="cr-wrap"><table className="cr"><thead><tr><th className="cr-s">CRITERIA</th>{lenders.map((l) => <th key={l.col}><b>{l.label}</b>{l.name !== l.label && <small>{l.name.replace(l.label, "").trim()}</small>}{l.off && <em>{l.off}</em>}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.row}><th className="cr-s">{r.label || "·"}</th>{lenders.map((l) => {
        const k = key(r.row, l.col), orig = r.cells[l.col] ?? "", v = vals[k] ?? orig, st = state[k];
        return <td key={l.col} className={`cr-e ${st ?? ""}`}>{edit === k
          ? <textarea autoFocus className="cr-in" value={v} rows={Math.min(8, Math.max(2, Math.ceil(v.length / 28)))} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} onBlur={() => save(r.row, l.col, orig)} />
          : <div className="cr-txt cr-view" tabIndex={0} onClick={() => setEdit(k)} onFocus={() => setEdit(k)}>{v || <span className="m">—</span>}{st === "saving" && <small> saving…</small>}{st === "saved" && <small> ✓ saved</small>}</div>}</td>;
      })}</tr>)}</tbody></table></div>
  </>;
}
