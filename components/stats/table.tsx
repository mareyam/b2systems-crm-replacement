"use client";
import { useState } from "react";
import { usd } from "@/lib/stats/metrics";

export type Column = { key: string; label: string; money?: boolean; num?: boolean };
export type Line = Record<string, string | number | null>;
const SIZE = 15;

export function Table({ columns, rows, name }: { columns: Column[]; rows: Line[]; name: string }) {
  const [q, setQ] = useState(""), [page, setPage] = useState(0), [sort, setSort] = useState<{ key: string; up: boolean } | null>(null);
  const found = rows.filter((r) => !q || columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(q.toLowerCase())));
  // empty values stay at the bottom whichever way the column is sorted
  if (sort) found.sort((a, b) => { const x = a[sort.key], y = b[sort.key]; if (x === null || x === "") return 1; if (y === null || y === "") return -1; return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * (sort.up ? 1 : -1); });
  const pages = Math.max(1, Math.ceil(found.length / SIZE)), at = Math.min(page, pages - 1);
  return <div>
    <input className="st-search" type="search" placeholder={`Search ${name}…`} aria-label={`Search ${name}`} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
    <div className="st-scroll"><table>
      <thead><tr>{columns.map((c) => <th key={c.key} className={c.money || c.num ? "r" : ""} aria-sort={sort?.key === c.key ? (sort.up ? "ascending" : "descending") : undefined}><button type="button" onClick={() => setSort({ key: c.key, up: sort?.key === c.key ? !sort.up : !(c.money || c.num) })}>{c.label}{sort?.key === c.key ? (sort.up ? " ↑" : " ↓") : ""}</button></th>)}</tr></thead>
      <tbody>{found.slice(at * SIZE, at * SIZE + SIZE).map((r, i) => <tr key={i}>{columns.map((c) => <td key={c.key} className={c.money || c.num ? "r" : ""}>{r[c.key] === null || r[c.key] === "" ? "—" : c.money ? usd(Number(r[c.key])) : r[c.key]}</td>)}</tr>)}</tbody>
    </table></div>
    {!found.length && <div className="st-empty">Nothing matches.</div>}
    <footer><span>{found.length.toLocaleString("en-US")} rows</span><div><button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}>← Previous</button><span>Page {at + 1} of {pages}</span><button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next →</button></div></footer>
  </div>;
}
