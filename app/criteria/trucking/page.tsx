import { criteriaSheet } from "@/lib/server/reference";
import { truckingList } from "@/lib/criteria/sheet";
import { nameKey } from "@/lib/funders/names";
import { criteriaTable } from "@/lib/criteria/sheet";

/** The Dont Fund Trucking tab: lenders that do not fund the trucking industry, with a note of which ones are in the criteria sheet. */
export default async function Trucking({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams, sheet = await criteriaSheet();
  const names = truckingList(sheet.trucking), inCriteria = new Set(criteriaTable(sheet.criteria).lenders.map((l) => nameKey(l.name)));
  const rows = names.filter((n) => !q || n.toLowerCase().includes(q.toLowerCase()));
  return <div className="dash">
    <div className="dash-head"><h1>Lenders that don&apos;t fund trucking</h1></div>
    <p className="fm-s" style={{ marginTop: -6 }}>Read live from the <b>Dont Fund Trucking</b> tab. Names with a {"{…}"} note fund trucking only under that condition.</p>
    {sheet.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the criteria tabs.</b> {sheet.error}</div>}
    <form className="filters" action="/criteria/trucking"><input name="q" defaultValue={q} placeholder="Search lenders…" className="input" style={{ minWidth: 260 }} /><button className="chip">Search</button>{q && <a className="chip" href="/criteria/trucking">Reset</a>}<span className="m" style={{ alignSelf: "center" }}>{rows.length} of {names.length} lenders</span></form>
    <div className="dtable"><table><thead><tr><th>#</th><th>Lender</th><th>Condition noted in the sheet</th><th>In the criteria sheet</th></tr></thead><tbody>
      {rows.map((n, i) => { const cond = n.match(/\{(.*?)\}/)?.[1] ?? "", base = n.replace(/\{.*?\}/g, "").trim(); return <tr key={i}><td>{names.indexOf(n) + 1}</td><td><b>{base}</b></td><td className="m">{cond || "—"}</td><td>{inCriteria.has(nameKey(base)) ? "Yes" : "No"}</td></tr>; })}</tbody></table>
      {!rows.length && <div className="dempty">{names.length ? "No lenders match your search" : "Nothing found in the tab."}</div>}</div>
  </div>;
}
