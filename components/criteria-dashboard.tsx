"use client";
import { useMemo, useState } from "react";
import { CRITERIA, score, type CriterionKey, type DashboardInfo, type LenderLimits } from "@/lib/criteria/sheet";

const short = ["Revenue", "Time in business", "Credit score", "NSF max", "Positions min", "Positions max", "Daily balance", "Avg. transactions"];
type P = Record<CriterionKey, string>;

/** Merchant numbers in, lenders out. Same ✔ / ❌ rules and compliance maths as the Dashboard tab, but each lender is checked against its own column. */
export function CriteriaDashboard({ lenders, info, fromDeal }: { lenders: LenderLimits[]; info: DashboardInfo; fromDeal?: { id: string; name: string; values: Record<string, string> } }) {
  const start = Object.fromEntries(info.params.map((p) => [p.key, p.value === null ? "" : String(p.value)])) as P;
  const [raw, setRaw] = useState<P>(fromDeal ? ({ ...Object.fromEntries(CRITERIA.map((c) => [c.key, ""])), ...fromDeal.values } as P) : start), [q, setQ] = useState(""), [only, setOnly] = useState(false), [hide, setHide] = useState(false);
  const params = Object.fromEntries(CRITERIA.map((c) => [c.key, raw[c.key].trim() === "" || !Number.isFinite(Number(raw[c.key])) ? null : Number(raw[c.key])])) as Record<CriterionKey, number | null>;
  const rows = useMemo(() => lenders.map((l) => ({ l, s: score(l, params) })).sort((a, b) => b.s.compliance - a.s.compliance || b.s.match - a.s.match || a.l.label.localeCompare(b.l.label)), [lenders, JSON.stringify(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  const full = rows.filter((r) => r.s.compliance === 1), shown = rows.filter((r) => (!q || r.l.name.toLowerCase().includes(q.toLowerCase())) && (!only || r.s.compliance === 1) && (!hide || !r.l.off));
  return <>
    {fromDeal && <div className="cd-d">Numbers from deal <a className="link" href={`/deals/${encodeURIComponent(fromDeal.id)}`}>{fromDeal.name}</a>. A box left empty means the deal has no value for it yet. <a className="link" href="/criteria/dashboard">Clear</a></div>}
    <div className="cd-p"><div className="cd-h"><b>Parameters</b><span>Type a merchant&apos;s numbers. Leave a box empty to skip that criterion.</span><button className="chip" onClick={() => setRaw(start)}>Reset to the sheet&apos;s values</button></div>
      <div className="cd-g">{info.params.map((p, i) => <label key={p.key} className="ff"><span>{p.label}</span><input inputMode="decimal" value={raw[p.key]} onChange={(e) => setRaw({ ...raw, [p.key]: e.target.value })} aria-label={p.label} /><small className="m">{short[i]}</small></label>)}</div></div>
    <div className="cd-f"><b>{full.length}</b> lender{full.length === 1 ? "" : "s"} with 100% compliance{full.length > 0 && <div className="cd-chips">{full.map((r) => <span key={r.l.name} className={r.l.off ? "off" : ""} title={r.l.off || ""}>{r.l.label}</span>)}</div>}</div>
    <form className="filters" onSubmit={(e) => e.preventDefault()}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lenders…" className="input" style={{ minWidth: 240 }} />
      <label className="cd-t"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Only 100% compliance</label><label className="cd-t"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Hide inactive / unavailable</label>
      <span className="m" style={{ alignSelf: "center" }}>{shown.length} of {rows.length} lenders</span></form>
    <div className="cr-wrap"><table className="cr cd"><thead><tr><th className="cr-s">LENDER</th>{short.map((s) => <th key={s} className="c">{s}</th>)}<th className="c">Match</th><th className="c">Not 100% match</th><th className="c">Blank</th><th className="c">Compliance</th></tr></thead>
      <tbody>{shown.map(({ l, s }) => <tr key={l.name} className={l.off ? "off" : ""}><th className="cr-s"><b>{l.label}</b>{l.off && <em>{l.off}</em>}</th>
        {s.marks.map((m, i) => <td key={i} className={`c m${m === "✔" ? "y" : m === "❌" ? "n" : ""}`} title={l.limits[CRITERIA[i].key] === null ? "This lender lists no number" : `Lender: ${CRITERIA[i].test === ">=" ? "at least" : "no more than"} ${l.limits[CRITERIA[i].key]}`}>{m || "–"}</td>)}
        <td className="c">{s.match}</td><td className="c">{s.not}</td><td className="c">{s.blank}</td><td className={`c cp${s.compliance === 1 ? " full" : ""}`}>{Math.round(s.compliance * 1000) / 10}%</td></tr>)}</tbody></table>
      {!shown.length && <div className="dempty">No lenders match</div>}</div>
    {info.lists.length > 0 && <><h2 className="ydeals" style={{ borderBottom: 0, marginTop: 28 }}>Lender lists from the sheet</h2><p className="fm-s" style={{ marginTop: -4 }}>Typed by hand in the Dashboard tab.</p>
      <div className="cd-lists">{info.lists.map((x, i) => <div className="cd-l" key={i}><b>{x.title}</b><ul>{x.items.map((n, k) => <li key={k}>{n}</li>)}</ul></div>)}</div></>}
    {info.notes.length > 0 && <div className="cd-n"><b>Notes in the sheet</b>{info.notes.map((n, i) => <span key={i}>{n}</span>)}</div>}
  </>;
}
