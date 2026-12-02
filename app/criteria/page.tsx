import { criteriaSheet } from "@/lib/server/reference";
import { criteriaTable } from "@/lib/criteria/sheet";

const Cell = ({ v }: { v: string }) => !v ? <span className="m">—</span> : v.length > 140 ? <details className="cr-more"><summary>{v.slice(0, 90).replace(/\s+/g, " ")}…</summary><div>{v}</div></details> : <div className="cr-txt">{v}</div>;

/** The Criteria tab of the funders spreadsheet: every lender and everything it asks for, exactly as written in the sheet. */
export default async function Criteria({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams, sheet = await criteriaSheet(), t = criteriaTable(sheet.criteria);
  const keep = t.lenders.map((l) => ({ l, i: l.col })).filter(({ l }) => !q || l.name.toLowerCase().includes(q.toLowerCase()));
  return <div className="dash">
    <div className="dash-head"><h1>Criteria</h1></div>
    <p className="fm-s" style={{ marginTop: -6 }}>Read live from the <b>Criteria</b> tab of your funders spreadsheet. Change the sheet and this page changes.</p>
    {sheet.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the criteria tabs.</b> {sheet.error}</div>}
    <form className="filters" action="/criteria"><input name="q" defaultValue={q} placeholder="Search lenders…" className="input" style={{ minWidth: 260 }} /><button className="chip">Search</button>{q && <a className="chip" href="/criteria">Reset</a>}<span className="m" style={{ alignSelf: "center" }}>{keep.length} of {t.lenders.length} lenders · {t.rows.length} criteria rows</span></form>
    {keep.length ? <div className="cr-wrap"><table className="cr"><thead><tr><th className="cr-s">CRITERIA</th>{keep.map(({ l, i }) => <th key={i}><b>{l.label}</b>{l.name !== l.label && <small>{l.name.replace(l.label, "").trim()}</small>}{l.off && <em>{l.off}</em>}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, y) => <tr key={y}><th className="cr-s">{r.label || "·"}</th>{keep.map(({ i }) => <td key={i}><Cell v={r.cells[i]} /></td>)}</tr>)}</tbody></table></div>
      : <div className="dempty">{t.lenders.length ? "No lenders match your search" : "No criteria found."}</div>}
  </div>;
}
