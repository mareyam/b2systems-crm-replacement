import { CRITERIA, score, type CriterionKey, type LenderLimits } from "@/lib/criteria/sheet";
import type { LenderMatch } from "@/types";
import { EmailButton, type EmailSetup } from "./email-button";

const money = new Set<CriterionKey>(["revenue", "adb"]);
const show = (k: CriterionKey, v: number | null) => (v === null ? "—" : money.has(k) ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : String(Math.round(v * 10) / 10));
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Alex's Lenders as in the Dashboard tab: the deal's numbers down the left, one column per lender with ✔ / ❌, then the totals. */
export function AlexGrid({ lenders, params, matches, setup }: { lenders: LenderLimits[]; params: Record<CriterionKey, number | null>; matches: LenderMatch[]; setup: EmailSetup }) {
  const rows = lenders.map((l) => ({ l, s: score(l, params), m: matches.find((x) => norm(x.lender_name) === norm(l.name)) })).sort((a, b) => Number(!!a.l.off) - Number(!!b.l.off) || b.s.compliance - a.s.compliance || b.s.match - a.s.match);
  const full = rows.filter((r) => r.s.compliance === 1 && !r.l.off).length;
  return <div className="fm-g"><div className="fm-h"><div><h3>Alex&apos;s Lenders</h3><p>{lenders.length} lenders from the LENDER CRITERIA workbook, checked against this deal&apos;s numbers like the Dashboard tab.</p></div>
    <div className="fm-c"><span className="g">{full} with 100% compliance</span></div></div>
    {!lenders.length ? <div className="dempty">No lenders in the criteria sheet yet.</div> :
      <div className="cr-wrap"><table className="cr cd ag"><thead><tr><th className="cr-s">PARAMETERS</th><th className="c">VALUES</th>{rows.map(({ l }) => <th key={l.name} className="c"><b>{l.label}</b>{l.off && <em>{l.off}</em>}</th>)}</tr></thead>
        <tbody>
          {CRITERIA.map((c, i) => <tr key={c.key}><th className="cr-s">{c.label}</th><td className="c"><b>{show(c.key, params[c.key])}</b></td>{rows.map(({ l, s }) => <td key={l.name} className={`c m${s.marks[i] === "✔" ? "y" : s.marks[i] === "❌" ? "n" : ""}`} title={l.limits[c.key] === null ? "This lender lists no number" : `Lender: ${c.test === ">=" ? "at least" : "no more than"} ${l.limits[c.key]}`}>{s.marks[i]}</td>)}</tr>)}
          <tr><th className="cr-s">Match</th><td className="c" />{rows.map(({ l, s }) => <td key={l.name} className="c">{s.match}</td>)}</tr>
          <tr><th className="cr-s">Not 100% match</th><td className="c" />{rows.map(({ l, s }) => <td key={l.name} className="c">{s.not}</td>)}</tr>
          <tr><th className="cr-s">Count of blank</th><td className="c" />{rows.map(({ l, s }) => <td key={l.name} className="c">{s.blank}</td>)}</tr>
          <tr><th className="cr-s">Compliance percentage</th><td className="c" />{rows.map(({ l, s }) => <td key={l.name} className={`c cp${s.compliance === 1 ? " full" : ""}`}>{Math.round(s.compliance * 1000) / 10}%</td>)}</tr>
          <tr><th className="cr-s">Email</th><td className="c" />{rows.map(({ l, m }) => <td key={l.name} className="c">{m && !l.off ? <EmailButton setup={setup} target={{ group: "alex", lenderKey: m.lender_id, lenderName: l.label, emails: m.emails, portal: m.portal }} /> : l.off ? <span className="m" style={{ textTransform: "capitalize" }}>{l.off.toLowerCase()}</span> : "—"}</td>)}</tr>
        </tbody></table></div>}</div>;
}
