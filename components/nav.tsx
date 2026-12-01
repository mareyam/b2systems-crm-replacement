"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const LINKS = [["/", "Dashboard"], ["/merchants", "Merchants"], ["/deals", "Deals"], ["/statements", "Bank Statements"], ["/transactions", "Transaction Analysis"], ["/underwriting", "Underwriting"], ["/lenders", "Lender Matching"], ["/settings", "Settings"]];
export function Nav() {
  const path = usePathname();
  return <nav className="tabs">{LINKS.map(([h, l]) => <Link key={h} href={h} className={(h === "/" ? path === "/" : path.startsWith(h)) ? "on" : ""}>{l}</Link>)}</nav>;
}
