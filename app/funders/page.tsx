import Link from "next/link";
import { repo } from "@/lib/server/context";
import { nameKey, cleanName } from "@/lib/funders/names";
import { unavailableReason } from "@/lib/funders/match";
import type { Lender } from "@/types";
import { referenceData } from "@/lib/server/reference";
import { fit, hasProfile, PROFILE_KEYS, type Profile } from "@/lib/funders/profile";
import { ActiveToggle } from "@/components/active-toggle";
import { LiveForm } from "@/components/live-form";

interface B2 { funder_id: string; name: string; active: string; vetted: string; trade_name: string; legal_name: string; entity_type: string; website: string; submission_method: string; submission_email: string; phone: string; languages: string; address: string; tier: string; funding_range: string; term_range: string; country: string; states_any: string; states_none: string; restricted_industries: string; entity_types: string; entity_rule: string; credit_score: string }
interface Item { key: string; name: string; b2?: B2; alex?: Lender; state: string; tier: string; open: boolean }
const PAGE = 40;
const stateOf = (a: string) => a.match(/,\s*([A-Za-z .]+?)\s+\d{5}/)?.[1] ?? "";
const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].sort();
const chips = (v: string) => v.split(/,\s*(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
const money = (v: string) => (v && Number.isFinite(Number(v)) ? `$${Number(v).toLocaleString("en-US")}` : v || "—");

export default async function Funders({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { q = "", status = "", method = "", tier = "", state = "", country = "", list = "", vetted = "", industry = "", fitq = "", f = "", page = "1" } = sp;
  const prof = Object.fromEntries(PROFILE_KEYS.map((k) => [k, (sp[`m_${k}`] ?? "").trim()])) as unknown as Profile, profOn = hasProfile(prof);
  const ref = await referenceData(repo());
  const b2s = ref.funders as unknown as B2[], lenders = ref.lenders;

  // one row per company: the B2 directory first, then workbook lenders that are not already in it
  const byKey = new Map<string, Lender>(); for (const l of lenders) if (!byKey.has(nameKey(l.lender_name))) byKey.set(nameKey(l.lender_name), l);
  const used = new Set<string>(), items: Item[] = [];
  for (const b of b2s) { const k = nameKey(b.name), a = k ? byKey.get(k) : undefined; if (a) used.add(a.lender_id); items.push({ key: b.funder_id, name: b.name, b2: b, alex: a, state: stateOf(b.address), tier: b.tier, open: b.active === "yes" }); }
  for (const l of lenders) if (!used.has(l.lender_id) && byKey.get(nameKey(l.lender_name)) === l) items.push({ key: l.lender_id, name: cleanName(l.lender_name), alex: l, state: "", tier: "", open: !unavailableReason(l.lender_name) });

  const fits = new Map(items.map((x) => [x.key, fit(prof, x.alex, x.b2)]));
  const rows = items.filter((x) => (!profOn || (fitq === "nomatch" ? !fits.get(x.key)!.ok : fits.get(x.key)!.ok)) && (!vetted || (x.b2?.vetted ?? "").toLowerCase() === vetted) && (!industry || !x.b2 || !x.b2.restricted_industries.toLowerCase().includes(industry.toLowerCase())) && (!q || x.name.toLowerCase().includes(q.toLowerCase())) && (!list || (list === "b2" ? !!x.b2 : !!x.alex)) && (!status || (status === "active") === x.open)
    && (!method || x.b2?.submission_method === method) && (!tier || x.tier.includes(tier)) && (!state || x.state === state) && (!country || (x.b2?.country ?? "").includes(country)))
    .sort((a, b) => (a.tier || "~").localeCompare(b.tier || "~") || a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), p = Math.min(Math.max(1, Number(page) || 1), pages), shown = rows.slice((p - 1) * PAGE, p * PAGE);
  const open = f ? items.find((x) => x.key === f) : undefined;
  const qs = (o: Record<string, string>) => `/funders?${new URLSearchParams(Object.entries({ q, status, method, tier, state, country, list, vetted, industry, fitq, ...Object.fromEntries(PROFILE_KEYS.map((k) => [`m_${k}`, prof[k]])), ...o }).filter(([, v]) => v) as [string, string][]).toString()}`;
  const Sel = ({ name, label, opts, val }: { name: string; label: string; opts: string[][]; val: string }) => <label className="fsel"><select name={name} defaultValue={val} aria-label={label}><option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const Tags = ({ v }: { v: string }) => <div className="tags">{chips(v).map((c) => <i key={c}>{c}</i>)}</div>;

  return <div className="dash">
    <div className="dash-head"><h1>Funders</h1></div>
    {ref.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the funders spreadsheet.</b> {ref.error}</div>}
    <div className="fl-sum"><span><b>{b2s.length}</b> B2 System Lenders</span><span><b>{lenders.length}</b> Alex&apos;s Lenders</span><span><b>{items.length}</b> in total, with {items.filter((x) => x.b2 && x.alex).length} on both lists</span></div>
    <LiveForm className="mbar" keep={{ q }}>
      <div className="mbar-h"><b>Find funders</b><span>Type what the merchant has and pick filters. The list updates as you go. Leave a box empty to skip it.</span></div>
      <div className="mbar-f">{([["credit", "Credit score", "e.g. 650"], ["tib", "Years in business", "e.g. 3"], ["revenue", "Monthly revenue $", "e.g. 40000"], ["nsf", "NSFs per month", "e.g. 2"], ["positions", "Open positions", "e.g. 1"], ["adb", "Avg daily balance $", "e.g. 5000"], ["state", "Merchant state", "e.g. Texas"]] as const).map(([k, l, ph]) => <label key={k}><span>{l}</span><input className="input" name={`m_${k}`} defaultValue={prof[k]} placeholder={ph} inputMode={k === "state" ? "text" : "decimal"} /></label>)}
        {profOn && <label><span>Show</span><select className="input" name="fitq" defaultValue={fitq}><option value="">Matching</option><option value="nomatch">Not matching</option></select></label>}
        <label><span>List</span><select className="input" name="list" defaultValue={list}><option value="">All lists</option><option value="b2">B2 System Lenders</option><option value="alex">Alex&apos;s Lenders</option></select></label>
        <label><span>Status</span><select className="input" name="status" defaultValue={status}><option value="">Any status</option><option value="active">Active / accepting</option><option value="inactive">Inactive / unavailable</option></select></label>
        <label><span>Submission method</span><select className="input" name="method" defaultValue={method}><option value="">Any</option>{uniq(b2s.map((x) => x.submission_method)).map((v) => <option key={v}>{v}</option>)}</select></label>
        <label><span>Tier</span><select className="input" name="tier" defaultValue={tier}><option value="">Any tier</option>{["Tier A", "Tier B", "Tier C", "Tier D"].map((v) => <option key={v}>{v}</option>)}</select></label>
        <label><span>Funder state / region</span><select className="input" name="state" defaultValue={state}><option value="">Any</option>{uniq(items.map((x) => x.state)).map((v) => <option key={v}>{v}</option>)}</select></label>
        <label><span>Country</span><select className="input" name="country" defaultValue={country}><option value="">Any</option>{uniq(b2s.flatMap((x) => x.country.split(/,\s*/))).map((v) => <option key={v}>{v}</option>)}</select></label>
        <label><span>Vetted</span><select className="input" name="vetted" defaultValue={vetted}><option value="">Any</option><option value="vetted">Vetted</option><option value="unvetted">Unvetted</option></select></label>
        <label><span>Funds industry</span><input className="input" name="industry" defaultValue={industry} placeholder="e.g. Trucking" /></label>
        <div className="mbar-b"><button type="button" className="chip" data-reset>Reset all</button></div></div>
      <div className="mbar-r"><b>{rows.length}</b> of {items.length} funders{profOn ? (fitq === "nomatch" ? " do not match this merchant" : " match this merchant") : ""}</div></LiveForm>
    <div className="dtable"><table><thead><tr><th>Name</th><th>List</th><th>Vetted</th><th>Tier ▴</th><th>State</th><th>Country</th><th>Active</th>{profOn && <th>Fit</th>}</tr></thead><tbody>
      {shown.map((x) => <tr key={x.key}><td><Link href={qs({ f: x.key, page: String(p) })} className="mcell"><span className="av">{x.name.charAt(0)}</span><span><b>{x.name}</b><small>{x.b2 ? x.b2.submission_method : "Criteria workbook"}{x.alex && unavailableReason(x.alex.lender_name) ? ` · ${unavailableReason(x.alex.lender_name)}` : ""}</small></span></Link></td>
        <td><span className="fl-src">{x.b2 && <em className="b">B2 System</em>}{x.alex && <em className="a">Alex&apos;s</em>}</span></td>
        <td>{x.b2 ? <span className={`pill ${x.b2.vetted.toLowerCase() === "vetted" ? "good" : "warn"}`}><i />{x.b2.vetted || "Unvetted"}</span> : "—"}</td><td>{x.tier || "—"}</td><td>{x.state || ""}</td><td>{x.b2?.country || "—"}</td><td>{x.b2 ? <ActiveToggle name={x.b2.name} active={x.b2.active === "yes"} /> : <span className={`sw${x.open ? " on" : ""}`} title={x.open ? "Active" : "Inactive or unavailable"} />}</td>{profOn && <td>{fits.get(x.key)!.ok ? <span className="pill good"><i />Match</span> : <span className="pill warn" title={fits.get(x.key)!.why.join(" · ")}><i />{fits.get(x.key)!.why[0]}</span>}</td>}</tr>)}
    </tbody></table>{!shown.length && <div className="dempty">{items.length ? "No funders match these filters" : "No funders yet. Run the funder and lender imports."}</div>}
      <div className="pager"><span className="m">Total {rows.length} funders</span><span className="pgs">{p > 1 && <Link href={qs({ page: String(p - 1) })}>‹</Link>}{Array.from({ length: pages }, (_, i) => i + 1).map((n) => <Link key={n} className={n === p ? "on" : ""} href={qs({ page: String(n) })}>{n}</Link>)}{p < pages && <Link href={qs({ page: String(p + 1) })}>›</Link>}</span>
        <span className="pn">{p > 1 && <Link className="chip" href={qs({ page: String(p - 1) })}>Previous</Link>}{p < pages && <Link className="chip" href={qs({ page: String(p + 1) })}>Next</Link>}</span></div></div>
    {open && <aside className="drawer"><Link href={qs({ f: "", page: String(p) })} className="x">✕</Link>
      <div className="dh"><span className="av">{open.name.charAt(0)}</span><div><b>{open.name}</b><small>{[open.b2 && "B2 System Lenders", open.alex && "Alex's Lenders"].filter(Boolean).join(" · ")}</small></div></div>
      {open.b2 && <><div className="fd-h">B2 System Lenders criteria</div>
        <div className="dact"><b>Active</b><ActiveToggle name={open.b2.name} active={open.b2.active === "yes"} /></div>
        {([["Vetted", open.b2.vetted], ["Trade name (DBA)", open.b2.trade_name], ["Legal name", open.b2.legal_name], ["Type of entity", open.b2.entity_type], ["Website", open.b2.website], ["Submission method", open.b2.submission_method], ["Submission email", open.b2.submission_email], ["Phone", open.b2.phone], ["Languages", open.b2.languages], ["Address", open.b2.address]] as [string, string][]).map(([k, v]) => <div className="kv" key={k}><span>{k}</span><b>{v || "—"}</b></div>)}
        <div className="kvb"><span>Tier</span><b>{open.b2.tier || "—"}</b></div>
        <div className="kvb"><span>Funding range <em>Between</em></span><b>{open.b2.funding_range || "—"}</b></div>
        <div className="kvb"><span>Term range <em>Between</em></span><b>{open.b2.term_range || "—"}</b></div>
        <div className="kvb"><span>Country <em>Is any of</em></span><Tags v={open.b2.country} /></div>
        <div className="kvb"><span>State / region <em>Is any of</em></span><Tags v={open.b2.states_any} /></div>
        {open.b2.states_none && <div className="kvb"><span>State / region <em>Is none of</em></span><Tags v={open.b2.states_none} /></div>}
        <div className="kvb"><span>Restricted industries <em>Is none of</em></span><Tags v={open.b2.restricted_industries} /></div>
        {open.b2.entity_types && <div className="kvb"><span>Entity type <em>{open.b2.entity_rule || "Is any of"}</em></span><Tags v={open.b2.entity_types} /></div>}
        <div className="kvb"><span>Credit score <em>At least</em></span><b>{open.b2.credit_score || "—"}</b></div></>}
      {open.alex && <><div className="fd-h">Alex&apos;s Lenders criteria</div>
        {unavailableReason(open.alex.lender_name) && <div className="fd-warn">Not accepting deals: {unavailableReason(open.alex.lender_name)}</div>}
        <div className="kv"><span>Listed as</span><b>{open.alex.lender_name}</b></div>
        <div className="kvb"><span>Minimum monthly revenue</span><b>{open.alex.min_monthly_revenue ? money(open.alex.min_monthly_revenue) : "—"}</b></div>
        <div className="kvb"><span>Minimum time in business</span><b>{open.alex.min_time_in_business_months ? `${Number(open.alex.min_time_in_business_months) / 12} year(s) (${open.alex.min_time_in_business_months} months)` : "—"}</b></div>
        <div className="kvb"><span>Minimum credit score</span><b>{open.alex.min_credit_score || "—"}</b></div>
        <div className="kvb"><span>Maximum NSF</span><b>{open.alex.max_nsf_per_month || "—"}</b></div>
        <div className="kvb"><span>Maximum existing positions</span><b>{open.alex.max_existing_positions || "—"}</b></div>
        <div className="kvb"><span>Minimum average daily balance</span><b>{open.alex.min_avg_daily_balance ? money(open.alex.min_avg_daily_balance) : "—"}</b></div>
        {open.alex.restricted_industries && <div className="kvb"><span>Does not fund</span><Tags v={open.alex.restricted_industries} /></div>}
        {open.alex.source_note && <div className="kvb"><span>Notes from the criteria workbook</span>{open.alex.source_note.split(" | ").map((n, i) => <p className="fd-note" key={i}>{n}</p>)}</div>}</>}
    </aside>}
  </div>;
}
