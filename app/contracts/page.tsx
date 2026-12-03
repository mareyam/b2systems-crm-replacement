import Link from "next/link";
import { repo } from "@/lib/server/context";
import type { Row } from "@/types";

/** The columns of the board, left to right. A deal moves right as its two contracts are sent and signed: funder first, then the merchant. */
const COLS = [
  { key: "send", title: "Send to funder", hint: "Nothing sent yet" },
  { key: "funder", title: "Funder signing", hint: "Waiting for the funder" },
  { key: "ready", title: "Send to merchant", hint: "Funder has signed" },
  { key: "merchant", title: "Merchant signing", hint: "Waiting for the merchant" },
  { key: "done", title: "Fully signed", hint: "Both have signed" },
] as const;
type Col = (typeof COLS)[number]["key"];
const colOf = (funder: string, merchant: string): Col => (merchant === "Signed" ? "done" : merchant === "Sent" || merchant === "Viewed" ? "merchant" : funder === "Signed" ? "ready" : funder === "Sent" || funder === "Viewed" ? "funder" : "send");
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const money = (v?: string) => { const n = Number((v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? `$${n.toLocaleString("en-US")}` : ""; };
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const label = (s: string) => (s === "Signed" ? "Signed" : s === "Viewed" ? "Opened" : s === "Sent" ? "Sent" : "Not sent");
const dot = (s: string) => (s === "Signed" ? "ok" : s === "Sent" || s === "Viewed" ? "wait" : "off");

/** Contracts: every funder submission on a board. Each deal has two separate contracts, the funder's first and then the merchant's. */
export default async function Contracts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const [subs, merchants, deals] = await repo().listMany(["Lender_Submissions", "Merchants", "Deals"]);
  const mname = (id: string) => merchants.find((m) => m.merchant_id === id)?.legal_name ?? id;
  const items = subs.map((s: Row) => {
    const funder = s.contract_status || "Not Sent", merchant = "Not Sent"; // the merchant contract is not connected yet
    return { s, funder, merchant, col: colOf(funder, merchant), merchantName: mname(s.merchant_id), amount: money(deals.find((d) => d.deal_id === s.deal_id)?.requested_amount) };
  }).filter((x) => !q || `${x.merchantName} ${x.s.lender_name} ${x.s.deal_id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.s.updated_at ?? "").localeCompare(a.s.updated_at ?? ""));

  return <div className="dash">
    <div className="dash-head"><h1>Contracts</h1></div>
    <div className="cb-bar">
      <p className="fm-s">Every deal has <b>two separate contracts</b>. The <b>funder</b> signs first. Then the <b>merchant</b> gets theirs.</p>
      <form action="/contracts"><input name="q" defaultValue={q} placeholder="Search merchant, funder or deal…" className="input" /></form>
    </div>
    <div className="cb-board">{COLS.map((c, i) => { const list = items.filter((x) => x.col === c.key); return <section key={c.key} className="cb-col">
      <header><span className="cb-n">{i + 1}</span><div><b>{c.title}</b><small>{c.hint}</small></div><em>{list.length}</em></header>
      <div className="cb-cards">{list.length ? list.map(({ s, funder, merchant, merchantName, amount }) => <article key={s.submission_id} className="cb-c">
        <div className="cb-c1"><span className="cb-av">{initials(merchantName)}</span><div><Link href={`/deals/${encodeURIComponent(s.deal_id)}`}><b>{merchantName}</b></Link><small>{s.lender_name}{amount ? ` · ${amount}` : ""}</small></div></div>
        <div className="cb-sig">
          <div className={`cb-s ${dot(funder)}`}><i /><span>Funder</span><b>{label(funder)}</b><small>{day(s.contract_signed_at || s.contract_sent_at)}</small></div>
          <div className={`cb-s ${dot(merchant)}`}><i /><span>Merchant</span><b>{funder === "Signed" ? "Ready" : "Waiting"}</b><small /></div>
        </div>
        <div className="cb-f"><Link href="/emails" className="cb-l">Open conversation</Link>{c.key === "ready" && <button type="button" className="cb-go" disabled title="Merchant contract sending is not connected yet">Send to merchant</button>}</div>
      </article>) : <div className="cb-empty">Nothing here</div>}</div>
    </section>; })}</div>
  </div>;
}
