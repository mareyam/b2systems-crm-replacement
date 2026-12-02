"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { OPEN_SUBMIT } from "./submit-panel";

const I = ({ d }: { d: ReactNode }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>;
const ICON = {
  dash: <I d={<><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>} />,
  chat: <I d={<path d="M4 5h16v11H9l-5 4V5z" />} />,
  mail: <I d={<><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 8l9 6 9-6" /></>} />,
  deals: <I d={<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 12l2 2 4-4" /></>} />,
  funders: <I d={<><rect x="4" y="8" width="16" height="12" rx="3" /><path d="M9 8V6a3 3 0 016 0v2M12 12v4M10.5 13h3" /></>} />,
  contacts: <I d={<><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="11" r="2" /><path d="M6 16c.5-1.5 5.5-1.5 6 0M14 10h4M14 13h4" /></>} />,
  merchants: <I d={<><path d="M4 9l2-5h12l2 5M5 9v11h14V9" /><path d="M10 20v-5h4v5" /></>} />,
  applicants: <I d={<><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20c1-4 9-4 10 0M17 14l1.5 1.5L21 13" /></>} />,
  analytics: <I d={<><rect x="4" y="12" width="4" height="8" rx="1" /><rect x="10" y="6" width="4" height="14" rx="1" /><rect x="16" y="9" width="4" height="11" rx="1" /></>} />,
  activity: <I d={<><path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7L4 9M4 4v5h5M12 8v4l3 2" /></>} />,
  credits: <I d={<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>} />,
  stmt: <I d={<><path d="M7 3h8l4 4v14H7z" /><path d="M15 3v4h4M10 12h6M10 16h6" /></>} />,
  tx: <I d={<path d="M4 7h14l-3-3M20 17H6l3 3" />} />,
  uw: <I d={<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>} />,
  cog: <I d={<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>} />,
};
type Item = { label: string; icon: ReactNode; href?: string };
const TOP: Item[] = [
  { label: "Dashboard", icon: ICON.dash, href: "/" }, { label: "Chat", icon: ICON.chat }, { label: "Mail", icon: ICON.mail },
  { label: "Deals", icon: ICON.deals, href: "/deals" }, { label: "Funders", icon: ICON.funders, href: "/funders" },
];
const GROUPS: { label: string; icon: ReactNode; items: Item[] }[] = [
  { label: "Contacts", icon: ICON.contacts, items: [{ label: "Merchants", icon: ICON.merchants, href: "/merchants" }, { label: "Applicants", icon: ICON.applicants, href: "/applicants" }] },
  { label: "Analytics", icon: ICON.analytics, items: [{ label: "Activity", icon: ICON.activity }, { label: "Credits", icon: ICON.credits }] },
  { label: "Underwriting", icon: ICON.uw, items: [{ label: "Bank Statements", icon: ICON.stmt, href: "/statements" }, { label: "Transaction Analysis", icon: ICON.tx, href: "/transactions" }, { label: "Underwriting", icon: ICON.uw, href: "/underwriting" }, { label: "Lender Matching", icon: ICON.funders, href: "/lenders" }, { label: "Settings", icon: ICON.cog, href: "/settings" }] },
];

function Row({ it, path, sub }: { it: Item; path: string; sub?: boolean }) {
  const on = it.href ? (it.href === "/" ? path === "/" : path.startsWith(it.href)) : false;
  const cls = `sb-row${sub ? " sub" : ""}${on ? " on" : ""}${it.href ? "" : " soon"}`;
  const body = <>{it.icon}<span>{it.label}</span>{!it.href && <em>Soon</em>}</>;
  return it.href ? <Link href={it.href} className={cls}>{body}</Link> : <span className={cls} aria-disabled title="Not built yet">{body}</span>;
}

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState<Record<string, boolean>>({ Contacts: true, Analytics: true, Underwriting: false });
  return (
    <aside className="sidebar">
      <div className="sb-brand"><span className="sb-logo">B2</span><span>SYSTEMS</span></div>
      <button type="button" className="sb-submit" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_SUBMIT))}>Submit deal <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h8l4 4v14H7z" /><path d="M13 17v-5M10.5 14.5L13 12l2.5 2.5" /></svg></button>
      <nav className="sb-nav">
        {TOP.map((it) => <Row key={it.label} it={it} path={path} />)}
        {GROUPS.map((g) => (
          <div key={g.label}>
            <button className="sb-row sb-group" onClick={() => setOpen({ ...open, [g.label]: !open[g.label] })} aria-expanded={!!open[g.label]}>
              {g.icon}<span>{g.label}</span><svg className={open[g.label] ? "up" : ""} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6" /></svg>
            </button>
            {open[g.label] && <div className="sb-sub">{g.items.map((it) => <Row key={it.label} it={it} path={path} sub />)}</div>}
          </div>
        ))}
      </nav>
      <div className="sb-bottom">
        <div className="sb-help"><b>Any questions?</b><span>Book a call to talk to us.</span><button type="button" disabled title="Not available in this app"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15 15 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11 11 0 003.5.56 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1 11 11 0 00.56 3.5 1 1 0 01-.25 1z" /></svg>Book a walkthrough</button></div>
        <div className="sb-credits"><b>Trial credits remaining</b><div className="sb-cr"><span>InFlow</span><span>— remaining</span></div><div className="sb-bar"><i style={{ width: "0%" }} /></div>
          <button type="button" disabled className="sb-bill" title="Not available in this app">View billing</button>
          <p>Before your credits run out, <u>Talk to sales</u> about more favorable volume pricing.</p></div>
        <div className="sb-user"><span className="sb-avatar">U</span><div><b>Underwriter</b><small>Local workspace</small></div><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg></div>
      </div>
    </aside>
  );
}
