import type { LenderMatch } from "@/types";
import type { FunderMatch } from "@/lib/funders/match";
import { unavailableReason } from "@/lib/funders/match";
import { Badge } from "./ui";

interface Row { id: string; name: string; status: "Eligible" | "Needs review" | "Ineligible" | "Unavailable"; chips: string[]; why: string; more: string[] }
const order = { Eligible: 0, "Needs review": 1, Ineligible: 2, Unavailable: 3 } as const;

const fromFunder = (f: FunderMatch): Row => ({ id: f.funder_id, name: f.name, status: f.status, chips: [f.tier, f.vetted ? "Vetted" : "Unvetted", f.active ? "Active" : ""].filter(Boolean),
  why: (f.status === "Ineligible" ? f.notMet : f.status === "Needs review" ? f.missing.map((m) => `Missing: ${m}`) : f.met).slice(0, 3).join(" · ") || "No criteria listed", more: [...f.met.map((x) => `✓ ${x}`), ...f.notMet.map((x) => `✗ ${x}`), ...f.missing.map((x) => `? Missing ${x}`), ...f.notes] });
const fromLender = (l: LenderMatch): Row => {
  const off = unavailableReason(l.lender_name);
  const status = off ? "Unavailable" : l.status === "Eligible" ? "Eligible" : l.status === "Ineligible" ? "Ineligible" : "Needs review";
  return { id: l.lender_id, name: l.lender_name.replace(/\s*\([^)]*\)\s*/g, " ").trim() || l.lender_name, status, chips: off ? [off] : [],
    why: off ? `Not accepting deals: ${off}` : (status === "Ineligible" ? l.notMet : status === "Needs review" ? l.missing : l.met).slice(0, 3).join(" · ") || "No criteria recorded",
    more: [...l.met.map((x) => `✓ ${x}`), ...l.notMet.map((x) => `✗ ${x}`), ...l.missing.map((x) => `? ${x}`), ...(l.source_note ? [l.source_note.slice(0, 300)] : [])] };
};

function Table({ rows }: { rows: Row[] }) {
  return <div className="dd-ftable fm-t"><table><thead><tr><th>Funder</th><th>Match</th><th>Why</th></tr></thead><tbody>
    {rows.map((r) => <tr key={r.id}><td><b>{r.name}</b>{r.chips.length > 0 && <small>{r.chips.join(" · ")}</small>}</td><td><Badge>{r.status}</Badge></td>
      <td className="m">{r.why}{r.more.length > 0 && <details className="fm-d"><summary>Details</summary><ul>{r.more.map((x, i) => <li key={i}>{x}</li>)}</ul></details>}</td></tr>)}</tbody></table></div>;
}

function Group({ title, sub, rows, empty }: { title: string; sub: string; rows: Row[]; empty: string }) {
  const sorted = [...rows].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const by = (s: Row["status"]) => sorted.filter((r) => r.status === s);
  const good = [...by("Eligible"), ...by("Needs review")], bad = [...by("Ineligible"), ...by("Unavailable")];
  return <div className="fm-g"><div className="fm-h"><div><h3>{title}</h3><p>{sub}</p></div>
    <div className="fm-c"><span className="g">{by("Eligible").length} eligible</span><span className="w">{by("Needs review").length} need review</span><span>{by("Ineligible").length} ineligible</span>{by("Unavailable").length > 0 && <span>{by("Unavailable").length} unavailable</span>}</div></div>
    {!rows.length ? <div className="dempty">{empty}</div> : <>
      {good.length ? <><Table rows={good.slice(0, 15)} />{good.length > 15 && <details className="fm-more"><summary>Show {good.length - 15} more eligible or needs-review funders</summary><Table rows={good.slice(15)} /></details>}</> : <div className="dempty" style={{ padding: "22px 10px" }}>No funder is eligible or open to review yet.</div>}
      {bad.length > 0 && <details className="fm-more"><summary>Show {bad.length} ineligible or unavailable funders</summary><Table rows={bad} /></details>}</>}</div>;
}

/** The deal's funder matches in two groups: B2 System Lenders (the funder directory) and Alex's Lenders (the criteria workbook). */
export function FunderMatches({ b2, alex }: { b2: FunderMatch[]; alex: LenderMatch[] }) {
  return <section id="funder-matches" className="fm"><h2>Funders matching your criteria</h2>
    <p className="fm-s">Matched from this deal&apos;s merchant details. Anything missing is listed as needing review, never assumed.</p>
    <Group title="B2 System Lenders" sub={`${b2.length} funders from the B2 funder directory, matched on each funder's own criteria.`} rows={b2.map(fromFunder)} empty="No funders in the Funders tab yet." />
    <Group title="Alex's Lenders" sub={`${alex.length} lenders from the LENDER CRITERIA workbook, matched on its criteria.`} rows={alex.map(fromLender)} empty="No lenders in the Lenders tab yet." />
  </section>;
}
