import Link from "next/link";
import { repo } from "@/lib/server/context";
import { STAGES, isClosed, stageOf } from "@/lib/deals/pipeline";
import type { Deal, Merchant } from "@/types";

const days = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };
const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v) as [string, string][]); const s = p.toString(); return s ? `?${s}` : ""; };

export default async function Deals({ searchParams }: { searchParams: Promise<{ view?: string; scope?: string; q?: string; sort?: string }> }) {
  const { view = "board", scope = "all", q = "", sort = "newest" } = await searchParams;
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const history = (await repo().list("Deal_Status_History").catch(() => [])) as unknown as { deal_id: string; changed_at: string }[];
  const merchants = new Map((m0 as unknown as Merchant[]).map((m) => [m.merchant_id, m]));
  const lastChange = new Map<string, string>();
  for (const h of history) if (h.changed_at > (lastChange.get(h.deal_id) ?? "")) lastChange.set(h.deal_id, h.changed_at);
  let deals = d0 as unknown as Deal[];
  const needle = q.trim().toLowerCase();
  if (needle) deals = deals.filter((d) => `${merchants.get(d.merchant_id)?.legal_name ?? ""} ${d.deal_id}`.toLowerCase().includes(needle));
  if (scope === "action") deals = deals.filter((d) => !isClosed(d.status));
  deals = [...deals].sort((a, b) => (sort === "oldest" ? 1 : -1) * a.created_at.localeCompare(b.created_at));
  const base = { view, scope, q, sort };

  return <div className="dash">
    <form className="dsearch no-print" action="/deals"><input name="q" defaultValue={q} placeholder="Search merchants..." className="input" /><input type="hidden" name="view" value={view} /><input type="hidden" name="scope" value={scope} /></form>
    <h1>Deals</h1>
    <div className="dbar">
      <div className="dash-filters">
        <Link className={`chip${scope === "all" ? " on" : ""}`} href={`/deals${qs({ ...base, scope: "all" })}`}>All deals</Link>
        <Link className={`chip${scope === "action" ? " on" : ""}`} href={`/deals${qs({ ...base, scope: "action" })}`}>Action required</Link>
      </div>
      <div className="dash-filters">
        <Link className="chip" href={`/deals${qs({ ...base, sort: sort === "newest" ? "oldest" : "newest" })}`}>Created · {sort === "newest" ? "Newest" : "Oldest"}</Link>
        <span className="seg"><Link className={view === "table" ? "on" : ""} href={`/deals${qs({ ...base, view: "table" })}`}>Table</Link><Link className={view === "board" ? "on" : ""} href={`/deals${qs({ ...base, view: "board" })}`}>Board</Link></span>
      </div>
    </div>
    {view === "table" ? <div className="dtable"><table><thead><tr><th>Merchant</th><th>Applicant</th><th>Stage</th><th>Status</th><th>Created at</th></tr></thead><tbody>
      {deals.map((d) => { const m = merchants.get(d.merchant_id); const nm = m?.legal_name ?? d.merchant_id; return <tr key={d.deal_id}><td><Link href={`/deals/${d.deal_id}`} className="mcell"><span className="av">{nm.charAt(0)}</span><span><b>{nm}</b><small>{d.deal_id}</small></span></Link></td><td>{m?.owner || "—"}</td><td>{stageOf(d.status).label}</td><td><span className="pill"><i />{d.status || "unset"}</span></td><td>{d.created_at ? new Date(d.created_at).toLocaleDateString("en-US") : "—"}</td></tr>; })}
      </tbody></table>{!deals.length && <div className="dempty">No deals found</div>}</div>
    : <div className="board">{STAGES.map((st) => { const col = deals.filter((d) => stageOf(d.status).key === st.key); return <div className="bcol" key={st.key}>
        <div className="bhead"><span><i style={{ background: st.dot }} />{st.label}</span><em>{col.length}</em></div>
        {col.length ? col.map((d) => { const m = merchants.get(d.merchant_id); const nm = m?.legal_name ?? d.merchant_id; const n = days(lastChange.get(d.deal_id) || d.updated_at || d.created_at); const closed = isClosed(d.status); return <Link href={`/deals/${d.deal_id}`} className="bcard" key={d.deal_id}>
          <div className="bm"><span className="av">{nm.charAt(0)}</span><span><small>Merchant</small><b>{nm}</b><small>{m?.state || "—"}</small></span></div>
          <div className="btags">{m?.owner && <span className="tag">{m.owner}</span>}{!closed && <span className="tag act">Action required</span>}</div>
          <div className="bdays">{n === null ? "—" : `${n} day${n === 1 ? "" : "s"} in this stage`}</div></Link>; })
          : <div className="bempty"><b>No deals</b><span>Nothing currently matches this stage.</span></div>}
      </div>; })}</div>}
  </div>;
}
