"use client";
import { useRouter } from "next/navigation";

const Chev = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='none' stroke='%23aab0b8' stroke-width='2'%3E%3Cpath d='M2 4l4 4 4-4'/%3E%3C/svg%3E\") right 10px center no-repeat";
const Sel = ({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: React.ReactNode; label: string }) =>
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="bf-sel" style={{ background: `#17181b ${Chev}` }}>{children}</select>;

/** Status, scope and sort filters plus the Table / Board switch for the Deals page. */
export function BoardFilters({ stages, status, scope, sort, view, q }: { stages: { key: string; label: string }[]; status: string; scope: string; sort: string; view: string; q: string }) {
  const r = useRouter();
  const go = (o: Record<string, string>) => { const p = new URLSearchParams({ status, scope, sort, view, q, ...o }); for (const [k, v] of [...p]) if (!v || (k === "scope" && v === "all") || (k === "view" && v === "board") || (k === "sort" && v === "newest")) p.delete(k); r.push(`/deals${p.toString() ? `?${p}` : ""}`); };
  return <div className="bf"><div className="bf-l">
    <Sel label="Status" value={status} onChange={(v) => go({ status: v })}><option value="">Status</option>{stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Sel>
    <Sel label="Scope" value={scope} onChange={(v) => go({ scope: v })}><option value="all">All deals</option><option value="action">Action required</option></Sel></div>
    <div className="bf-r"><Sel label="Sort" value={sort} onChange={(v) => go({ sort: v })}><option value="newest">Created · Newest</option><option value="oldest">Created · Oldest</option></Sel>
      <span className="seg"><button className={view === "table" ? "on" : ""} onClick={() => go({ view: "table" })}>≡ Table</button><button className={view === "board" ? "on" : ""} onClick={() => go({ view: "board" })}>▦ Board</button></span></div></div>;
}
