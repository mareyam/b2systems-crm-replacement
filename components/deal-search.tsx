"use client";
import Link from "next/link";
import { useState } from "react";
export interface DealOption { dealId: string; merchantId: string; merchant: string }
export function DealSearch({ base, selected, options }: { base: string; selected?: string; options: DealOption[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const matches = needle ? options.filter((o) => `${o.merchant} ${o.merchantId} ${o.dealId}`.toLowerCase().includes(needle)) : [];
  const current = options.find((o) => o.dealId === selected);
  return (
    <div className="mb-4">
      {current && <div className="mb-2"><b>{current.merchant}</b> <span className="m">{current.merchantId} · {current.dealId}</span></div>}
      <input type="search" className="input w-full" placeholder={`Search ${options.length} deal(s) by merchant name or ID`} value={q} onChange={(e) => setQ(e.target.value)} />
      {needle && <div className="panel mt-1">{matches.slice(0, 20).map((o) => <Link key={o.dealId} className="block py-1 link" href={`${base}?deal=${encodeURIComponent(o.dealId)}`} onClick={() => setQ("")}>{o.merchant} · {o.dealId}</Link>)}{!matches.length && <span className="m">No match.</span>}{matches.length > 20 && <span className="m">Showing 20 of {matches.length}. Type more.</span>}</div>}
    </div>
  );
}
