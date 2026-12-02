import Link from "next/link";
import { repo } from "@/lib/server/context";

interface Funder { funder_id: string; name: string; active: string; vetted: string; trade_name: string; legal_name: string; entity_type: string; website: string; submission_method: string; submission_email: string; phone: string; languages: string; address: string; tier: string; funding_range: string; term_range: string; country: string; states_any: string; states_none: string; restricted_industries: string; entity_types: string; entity_rule: string; credit_score: string }
const PAGE = 40;
const stateOf = (a: string) => a.match(/,\s*([A-Za-z .]+?)\s+\d{5}/)?.[1] ?? "";
const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].sort();
const chips = (v: string) => v.split(/,\s*(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);

export default async function Funders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { q = "", status = "", method = "", tier = "", state = "", country = "", f = "", page = "1" } = sp;
  const all = (await repo().list("Funders").catch(() => [])) as unknown as Funder[];
  const withState = all.map((x) => ({ ...x, state: stateOf(x.address) }));
  const rows = withState.filter((x) => (!q || x.name.toLowerCase().includes(q.toLowerCase())) && (!status || (status === "active") === (x.active === "yes")) && (!method || x.submission_method === method)
    && (!tier || x.tier.includes(tier)) && (!state || x.state === state) && (!country || x.country.includes(country))).sort((a, b) => a.tier.localeCompare(b.tier) || a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), p = Math.min(Math.max(1, Number(page) || 1), pages);
  const shown = rows.slice((p - 1) * PAGE, p * PAGE);
  const open = f ? withState.find((x) => x.funder_id === f) : undefined;
  const qs = (o: Record<string, string>) => `/funders?${new URLSearchParams(Object.entries({ q, status, method, tier, state, country, ...o }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const Sel = ({ name, label, opts, val }: { name: string; label: string; opts: string[][]; val: string }) => <label className="fsel"><select name={name} defaultValue={val} aria-label={label}><option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;

  return <div className="dash">
    <form className="dsearch no-print" action="/funders"><input name="q" defaultValue={q} placeholder="Search funders..." className="input" /></form>
    <div className="dash-head"><h1>Funders</h1><Link className="chip pri" href="/funders">+ Add new funder</Link></div>
    <details className="legend-box" open><summary><b>Verified direct funders</b><span>B2 Systems conducts extensive due diligence on every funder in this directory.</span></summary>
      <div className="lg3"><div><i className="gold" /> <b>Most accurate matching</b><small>Gold checkmark · Fastest offers</small><p>Share a deal workspace with the funder&apos;s underwriting team and message them directly in Chat.</p></div>
        <div><i className="blue" /> <b>More accurate matching</b><small>Blue checkmark · Faster responses</small><p>B2 Systems works directly with the funder to refine its underwriting criteria.</p></div>
        <div><i className="none" /> <b>Standard matching</b><small>No checkmark</small><p>B2 Systems uses the funder&apos;s underwriting criteria sheet to match your deal.</p></div></div>
      <div className="lg2"><span><em className="pill good"><i />Vetted</em> These funders have passed due diligence and have an established track record on B2 Systems.</span><span><em className="pill warn"><i />Unvetted</em> These funders have passed due diligence and are still building a track record on B2 Systems.</span></div></details>
    <form className="filters" action="/funders"><input type="hidden" name="q" value={q} />
      <Sel name="status" label="Status" val={status} opts={[["active", "Active"], ["inactive", "Inactive"]]} />
      <Sel name="method" label="Submission method" val={method} opts={uniq(all.map((x) => x.submission_method)).map((v) => [v, v])} />
      <Sel name="tier" label="Tier" val={tier} opts={["Tier A", "Tier B", "Tier C", "Tier D"].map((v) => [v, v])} />
      <Sel name="state" label="State / region" val={state} opts={uniq(withState.map((x) => x.state)).map((v) => [v, v])} />
      <Sel name="country" label="Country" val={country} opts={uniq(all.flatMap((x) => x.country.split(/,\s*/))).map((v) => [v, v])} />
      <button className="chip">Apply</button><Link className="chip" href="/funders">Reset</Link></form>
    <div className="dtable"><table><thead><tr><th>Name</th><th>Vetted</th><th>Tier ▴</th><th>State</th><th>Country</th><th>Active</th></tr></thead><tbody>
      {shown.map((x) => <tr key={x.funder_id}><td><Link href={qs({ f: x.funder_id, page: String(p) })} className="mcell"><span className="av">{x.name.charAt(0)}</span><span><b>{x.name}</b><small>{x.submission_method}{x.submission_email ? " submissions" : ""}</small></span></Link></td>
        <td><span className={`pill ${x.vetted.toLowerCase() === "vetted" ? "good" : "warn"}`}><i />{x.vetted || "Unvetted"}</span></td><td>{x.tier || "—"}</td><td>{x.state || ""}</td><td>{x.country || "—"}</td><td><span className={`sw${x.active === "yes" ? " on" : ""}`} title="Read-only here" /></td></tr>)}
    </tbody></table>{!shown.length && <div className="dempty">{all.length ? "No funders match these filters" : "No funders yet. Run the funder import."}</div>}
      <div className="pager"><span className="m">Total {rows.length} funders</span><span className="pgs">{p > 1 && <Link href={qs({ page: String(p - 1) })}>‹</Link>}{Array.from({ length: pages }, (_, i) => i + 1).map((n) => <Link key={n} className={n === p ? "on" : ""} href={qs({ page: String(n) })}>{n}</Link>)}{p < pages && <Link href={qs({ page: String(p + 1) })}>›</Link>}</span>
        <span className="pn">{p > 1 && <Link className="chip" href={qs({ page: String(p - 1) })}>Previous</Link>}{p < pages && <Link className="chip" href={qs({ page: String(p + 1) })}>Next</Link>}</span></div></div>
    {open && <aside className="drawer"><Link href={qs({ f: "", page: String(p) })} className="x">✕</Link>
      <div className="dh"><span className="av">{open.name.charAt(0)}</span><div><b>{open.name}</b><small>{open.tier}</small></div></div>
      <div className="dact"><b>Active</b><span className={`sw${open.active === "yes" ? " on" : ""}`} /></div>
      {([["Vetted", open.vetted], ["Trade name (DBA)", open.trade_name], ["Legal name", open.legal_name], ["Type of entity", open.entity_type], ["Website", open.website], ["Submission method", open.submission_method], ["Submission email", open.submission_email], ["Phone", open.phone], ["Languages", open.languages], ["Address", open.address]] as [string, string][]).map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v || "—"}</b></div>)}
      <div className="kvb"><span>Tier</span><b>{open.tier || "—"}</b></div>
      <div className="kvb"><span>Funding range <em>Between</em></span><b>{open.funding_range || "—"}</b></div>
      <div className="kvb"><span>Term range <em>Between</em></span><b>{open.term_range || "—"}</b></div>
      <div className="kvb"><span>Country <em>Is any of</em></span><div className="tags">{chips(open.country).map((c) => <i key={c}>{c}</i>)}</div></div>
      <div className="kvb"><span>State / region <em>Is any of</em></span><div className="tags">{chips(open.states_any).map((c) => <i key={c}>{c}</i>)}</div></div>
      {open.states_none && <div className="kvb"><span>State / region <em>Is none of</em></span><div className="tags">{chips(open.states_none).map((c) => <i key={c}>{c}</i>)}</div></div>}
      <div className="kvb"><span>Restricted industries <em>Is none of</em></span><div className="tags">{chips(open.restricted_industries).map((c) => <i key={c}>{c}</i>)}</div></div>
      {open.entity_types && <div className="kvb"><span>Entity type <em>{open.entity_rule || "Is any of"}</em></span><div className="tags">{chips(open.entity_types).map((c) => <i key={c}>{c}</i>)}</div></div>}
      <div className="kvb"><span>Credit score <em>At least</em></span><b>{open.credit_score || "—"}</b></div>
    </aside>}
  </div>;
}
