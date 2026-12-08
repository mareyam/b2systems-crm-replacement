import type { LenderMatch } from "@/types";
import type { FunderMatch } from "@/lib/funders/match";
import { unavailableReason } from "@/lib/funders/match";
import { Badge } from "./ui";
import { EmailButton, type EmailSetup } from "./email-button";
import { AlexGrid } from "./alex-grid";
import type { CriterionKey, LenderLimits } from "@/lib/criteria/sheet";

interface Row { group: "b2" | "alex"; emails: string[]; portal: string; id: string; name: string; status: "Eligible" | "Needs review" | "Ineligible" | "Unavailable"; chips: string[]; why: string; more: string[] }
const order = { Eligible: 0, "Needs review": 1, Ineligible: 2, Unavailable: 3 } as const;

const fromLender = (l: LenderMatch): Row => {
  const off = unavailableReason(l.lender_name);
  const status = off ? "Unavailable" : l.status === "Eligible" ? "Eligible" : l.status === "Ineligible" ? "Ineligible" : "Needs review";
  return { group: "alex", emails: l.emails, portal: l.portal, id: l.lender_id, name: l.lender_name.replace(/\s*\([^)]*\)\s*/g, " ").trim() || l.lender_name, status, chips: off ? [off] : [],
    why: off ? `Not accepting deals: ${off}` : (status === "Ineligible" ? l.notMet : status === "Needs review" ? l.missing : l.met).slice(0, 3).join(" · ") || "No criteria recorded",
    more: [...l.met.map((x) => `✓ ${x}`), ...l.notMet.map((x) => `✗ ${x}`), ...l.missing.map((x) => `? ${x}`), ...(l.source_note ? [l.source_note.slice(0, 300)] : [])] };
};

const B2_ROWS: [string, RegExp][] = [["Credit score", /^Credit score/], ["Country", /^Country/], ["State", /^(State|Serves|Does not serve|Excludes)/], ["Industry", /^Industry/], ["Type of entity", /^(Entity|Type of entity)/], ["Funding range", /^(Requested|Funding range)/]];
export type B2Values = (string | null)[];

/** B2 System funders laid out like Alex's grid: the deal's values down the left, one column per funder. */
function B2Table({ rows, values, setup }: { rows: FunderMatch[]; values: B2Values; setup: EmailSetup }) {
  const mark = (f: FunderMatch, re: RegExp) => {
    const bad = f.notMet.find((x) => re.test(x)), unknown = f.missing.find((x) => re.test(x)), ok = f.met.find((x) => re.test(x));
    return bad ? { t: "❌", c: "mn", why: bad } : unknown ? { t: "?", c: "", why: `Missing: ${unknown}` } : ok ? { t: "✔", c: "my", why: ok } : { t: "—", c: "", why: f.notes.find((x) => re.test(x)) ?? "This funder lists no rule" };
  };
  return <div className="cr-wrap"><table className="cr cd ag"><thead><tr><th className="cr-s">PARAMETERS</th><th className="c">VALUES</th>{rows.map((f) => <th key={f.funder_id} className="c"><b>{f.name}</b></th>)}</tr></thead><tbody>
    {B2_ROWS.map(([label, re], i) => <tr key={label}><th className="cr-s">{label}</th><td className="c"><b>{values[i] || "—"}</b></td>{rows.map((f) => { const m = mark(f, re); return <td key={f.funder_id} className={`c ${m.c}`} title={m.why}>{m.t}</td>; })}</tr>)}
    <tr><th className="cr-s">Match</th><td className="c" />{rows.map((f) => <td key={f.funder_id} className="c"><Badge>{f.status}</Badge></td>)}</tr>
    <tr><th className="cr-s">Tier</th><td className="c" />{rows.map((f) => <td key={f.funder_id} className="c">{[f.tier, f.vetted ? "Vetted" : "Unvetted"].filter(Boolean).join(" · ")}</td>)}</tr>
    <tr><th className="cr-s">Email</th><td className="c" />{rows.map((f) => <td key={f.funder_id} className="c">{f.status === "Eligible" || f.status === "Needs review" ? <EmailButton setup={setup} target={{ group: "b2", lenderKey: f.funder_id, lenderName: f.name, emails: f.emails, portal: f.portal }} /> : "—"}</td>)}</tr>
  </tbody></table></div>;
}

function B2Group({ funders, values, setup }: { funders: FunderMatch[]; values: B2Values; setup: EmailSetup }) {
  const sorted = [...funders].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const by = (s: Row["status"]) => sorted.filter((f) => f.status === s);
  const good = [...by("Eligible"), ...by("Needs review")], bad = sorted.filter((f) => f.status === "Ineligible" || !good.includes(f) && f.status !== "Eligible");
  return <div className="fm-g"><div className="fm-h"><div><h3>B2 System Lenders</h3><p>{funders.length} funders from the B2 funder directory, matched on each funder&apos;s own criteria.</p></div>
    <div className="fm-c"><span className="g">{by("Eligible").length} eligible</span><span className="w">{by("Needs review").length} need review</span><span>{by("Ineligible").length} ineligible</span></div></div>
    {!funders.length ? <div className="dempty">No funders in the Funders tab yet.</div> : <>
      {good.length ? <><B2Table rows={good.slice(0, 15)} values={values} setup={setup} />{good.length > 15 && <details className="fm-more"><summary>Show {good.length - 15} more eligible or needs-review funders</summary><B2Table rows={good.slice(15)} values={values} setup={setup} /></details>}</> : <div className="dempty" style={{ padding: "22px 10px" }}>No funder is eligible or open to review yet.</div>}
      {bad.length > 0 && <details className="fm-more"><summary>Show {bad.length} ineligible or unavailable funders</summary><B2Table rows={bad} values={values} setup={setup} /></details>}</>}</div>;
}

function Table({ rows, setup }: { rows: Row[]; setup: EmailSetup }) {
  return <div className="dd-ftable fm-t"><table><thead><tr><th>Funder</th><th>Match</th><th>Why</th><th>Email</th></tr></thead><tbody>
    {rows.map((r) => <tr key={r.id}><td><b>{r.name}</b>{r.chips.length > 0 && <small>{r.chips.join(" · ")}</small>}</td><td><Badge>{r.status}</Badge></td>
      <td className="m">{r.why}{r.more.length > 0 && <details className="fm-d"><summary>Details</summary><ul>{r.more.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}</td><td>{r.status === "Eligible" || r.status === "Needs review" ? <EmailButton setup={setup} target={{ group: r.group, lenderKey: r.id, lenderName: r.name, emails: r.emails, portal: r.portal }} /> : <span className="m">—</span>}</td></tr>)}</tbody></table></div>;
}

function Group({ title, sub, rows, empty, setup }: { title: string; sub: string; rows: Row[]; empty: string; setup: EmailSetup }) {
  const sorted = [...rows].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const by = (s: Row["status"]) => sorted.filter((r) => r.status === s);
  const good = [...by("Eligible"), ...by("Needs review")], bad = [...by("Ineligible"), ...by("Unavailable")];
  return <div className="fm-g"><div className="fm-h"><div><h3>{title}</h3><p>{sub}</p></div>
    <div className="fm-c"><span className="g">{by("Eligible").length} eligible</span><span className="w">{by("Needs review").length} need review</span><span>{by("Ineligible").length} ineligible</span>{by("Unavailable").length > 0 && <span>{by("Unavailable").length} unavailable</span>}</div></div>
    {!rows.length ? <div className="dempty">{empty}</div> : <>
      {good.length ? <><Table rows={good.slice(0, 15)} setup={setup} />{good.length > 15 && <details className="fm-more"><summary>Show {good.length - 15} more eligible or needs-review funders</summary><Table rows={good.slice(15)} setup={setup} /></details>}</> : <div className="dempty" style={{ padding: "22px 10px" }}>No funder is eligible or open to review yet.</div>}
      {bad.length > 0 && <details className="fm-more"><summary>Show {bad.length} ineligible or unavailable funders</summary><Table rows={bad} setup={setup} /></details>}</>}</div>;
}

/** The deal's funder matches in two groups: B2 System Lenders (the funder directory) and Alex's Lenders (the criteria workbook). */
export function FunderMatches({ b2, b2Values, alex, setup, grid }: { b2: FunderMatch[]; b2Values: B2Values; alex: LenderMatch[]; setup: EmailSetup; grid?: { lenders: LenderLimits[]; params: Record<CriterionKey, number | null> } }) {
  return <section id="funder-matches" className="fm"><h2>Funders matching your criteria</h2>
    <p className="fm-s">Matched from this deal&apos;s merchant details. Anything missing is listed as needing review, never assumed.</p>
    <B2Group funders={b2} values={b2Values} setup={setup} />
    {grid && grid.lenders.length ? <AlexGrid lenders={grid.lenders} params={grid.params} matches={alex} setup={setup} /> : <Group title="Alex's Lenders" sub={`${alex.length} lenders from the LENDER CRITERIA workbook, matched on its criteria.`} rows={alex.map(fromLender)} empty="No lenders in the Lenders tab yet." setup={setup} />}
  </section>;
}
