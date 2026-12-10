import Link from "next/link";
import { ClickRow } from "@/components/click-row";
import { repo } from "@/lib/server/context";
import { STAGES, isClosed, isMerged, stageOf } from "@/lib/deals/pipeline";
import type { Deal, Merchant } from "@/types";
import { BoardFilters } from "@/components/board-filters";
import { DeleteDeal } from "@/components/delete-deal";

const days = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };

export default async function Deals({ searchParams }: { searchParams: Promise<{ view?: string; scope?: string; q?: string; sort?: string; status?: string }> }) {
  const { view = "board", scope = "all", q = "", sort = "newest", status = "" } = await searchParams;
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const history = (await repo().list("Deal_Status_History").catch(() => [])) as unknown as { deal_id: string; changed_at: string }[];
  const merchants = new Map((m0 as unknown as Merchant[]).map((m) => [m.merchant_id, m]));
  const lastChange = new Map<string, string>();
  for (const h of history) if (h.changed_at > (lastChange.get(h.deal_id) ?? "")) lastChange.set(h.deal_id, h.changed_at);
  let deals = (d0 as unknown as Deal[]).filter((d) => !isMerged(d.status));
  const needle = q.trim().toLowerCase();
  if (needle) deals = deals.filter((d) => `${merchants.get(d.merchant_id)?.legal_name ?? ""} ${d.deal_id}`.toLowerCase().includes(needle));
  if (scope === "action") deals = deals.filter((d) => !isClosed(d.status));
  deals = [...deals].sort((a, b) => (sort === "oldest" ? 1 : -1) * a.created_at.localeCompare(b.created_at));

  const stageKey = status;
  if (stageKey) deals = deals.filter((d) => stageOf(d.status).key === stageKey);
  return <div className="dash">
    <h1 className="dd-h1">Deals</h1>
    <BoardFilters stages={STAGES.map((s) => ({ key: s.key, label: s.label }))} status={status} scope={scope} sort={sort} view={view} q={q} />
    {view === "table" ? <div className="dtable"><table><thead><tr><th>Merchant</th><th>Applicant</th><th>Stage</th><th>Status</th><th>Created at</th><th /></tr></thead><tbody>
      {deals.map((d) => { const m = merchants.get(d.merchant_id); const nm = m?.legal_name ?? d.merchant_id; return <ClickRow key={d.deal_id} href={`/deals/${d.deal_id}`}><td><Link href={`/deals/${d.deal_id}`} className="mcell"><span className="av">{nm.charAt(0)}</span><span><b>{nm}</b><small>{d.deal_id}</small></span></Link></td><td>{m?.owner || "—"}</td><td>{stageOf(d.status).label}</td><td><span className="pill"><i />{d.status || "unset"}</span></td><td>{d.created_at ? new Date(d.created_at).toLocaleDateString("en-US") : "—"}</td><td><DeleteDeal id={d.deal_id} name={nm} /></td></ClickRow>; })}
      </tbody></table>{!deals.length && <div className="dempty">No deals found</div>}</div>
    : <div className="board">{STAGES.map((st) => { const col = deals.filter((d) => stageOf(d.status).key === st.key); return <div className="bcol" key={st.key}>
        <div className="bhead"><span><i style={{ background: st.dot }} />{st.label}</span><em>{col.length}</em></div>
        {col.length ? col.map((d) => { const m = merchants.get(d.merchant_id); const nm = m?.legal_name ?? d.merchant_id; const n = days(lastChange.get(d.deal_id) || d.updated_at || d.created_at); const closed = isClosed(d.status); return <div className="bwrap" key={d.deal_id}><Link href={`/deals/${d.deal_id}`} className="bcard">
          <div className="bm"><span className="av">{nm.charAt(0)}</span><span><small>Merchant</small><b>{nm}</b><small>{m?.state || "—"}</small></span></div>
          <div className="btags">{m?.owner && <span className="tag">{m.owner}</span>}{!closed && <span className="tag act">Action required</span>}</div>
          <div className="bdays">{n === null ? "—" : `${n} day${n === 1 ? "" : "s"} in this stage`}</div></Link><DeleteDeal id={d.deal_id} name={nm} /></div>; })
          : <div className="bempty"><b>No deals</b><span>Nothing currently matches this stage.</span></div>}
      </div>; })}</div>}
  </div>;
}
