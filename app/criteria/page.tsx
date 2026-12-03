import { criteriaSheet } from "@/lib/server/reference";
import { criteriaTable } from "@/lib/criteria/sheet";

import { CriteriaGrid } from "@/components/criteria-grid";

/** The Criteria tab of the funders spreadsheet: every lender and everything it asks for, exactly as written in the sheet. */
export default async function Criteria({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; r?: string }> }) {
  const { q = "", show = "", r = "" } = await searchParams, sheet = await criteriaSheet(), t = criteriaTable(sheet.criteria);
  const keep = t.lenders.map((l) => ({ l, i: l.col })).filter(({ l }) => (!q || l.name.toLowerCase().includes(q.toLowerCase())) && (show !== "active" || !l.off));
  const rows = t.rows.filter((x) => !r || x.label.toLowerCase().includes(r.toLowerCase()));
  return <div className="dash">
    <div className="dash-head"><h1>Criteria</h1></div>
    <p className="fm-s" style={{ marginTop: -6 }}>Click any cell to change it. Changes are saved straight to the <b>Criteria</b> tab of your funders spreadsheet.</p>
    {sheet.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the criteria tabs.</b> {sheet.error}</div>}
    <form className="filters crbar" action="/criteria"><input name="q" defaultValue={q} placeholder="Search lenders…" className="input" /><input name="r" defaultValue={r} placeholder="Find a criteria row…" className="input" /><select name="show" defaultValue={show} className="input"><option value="">All lenders</option><option value="active">Active lenders only</option></select><button className="chip on">Apply</button>{(q || r || show) && <a className="chip" href="/criteria">Reset</a>}<span className="m crcount">{keep.length} of {t.lenders.length} lenders · {rows.length} of {t.rows.length} rows</span></form>
    {keep.length ? <CriteriaGrid lenders={keep.map(({ l }) => l)} rows={rows} />
      : <div className="dempty">{t.lenders.length ? "No lenders match your search" : "No criteria found."}</div>}
  </div>;
}
