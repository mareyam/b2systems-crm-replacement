"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Nav } from "./nav";
import { SubmitPanel } from "./submit-panel";

const Collapse = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></svg>;
const Bell = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 17V11a6 6 0 1112 0v6l1.5 2h-15L6 17zM10 21a2 2 0 004 0" /></svg>;
const Gift = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13M3 13h18M12 8c-2-4-6-4-6-1.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z" /></svg>;

const Search = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>;
/** Header search for the list pages that support it; it submits `q` to the current page. */
function TopSearch() {
  const path = usePathname(), sp = useSearchParams();
  const label = path === "/funders" ? "Search funders..." : path === "/deals" || path === "/merchants" ? "Search merchants..." : "";
  if (!label) return null;
  return <form className="tb-search" action={path}><span>{Search()}</span><input name="q" defaultValue={sp.get("q") ?? ""} placeholder={label} aria-label={label} />
    {[...sp.entries()].filter(([k]) => k !== "q" && k !== "page").map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</form>;
}

/** App frame: sidebar, top bar (collapse, referral, notifications) and the page content. */
export function Shell({ notice, children }: { notice?: ReactNode; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem("sidebar") === "collapsed"); } catch { /* storage unavailable */ } }, []);
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem("sidebar", c ? "open" : "collapsed"); } catch { /* ignore */ } return !c; });
  return <div className={`shell${collapsed ? " collapsed" : ""}`}><Nav />
    <main className="main">
      <header className="topbar"><div className="tb-l"><button className="tb-btn" onClick={toggle} aria-label="Toggle sidebar"><Collapse /></button><Suspense fallback={null}><TopSearch /></Suspense></div>
        <div className="tb-r"><span className="tb-ref" title="Referral program is not part of this app"><Gift />Refer &amp; earn $500</span><button className="tb-btn" aria-label="Notifications"><Bell /></button></div></header>
      <div className="content">{notice}{children}</div>
    </main><SubmitPanel /></div>;
}
