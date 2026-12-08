import Link from "next/link";
import { after } from "next/server";
import { repo } from "@/lib/server/context";
import { AutoRefresh } from "@/components/auto-refresh";
import { ghlClient, ghlConfigured } from "@/lib/server/ghl";
import { syncRepliesOnce } from "@/lib/server/emails";
import { syncInboxOnce } from "@/lib/server/inbox";
import { AI_TYPES } from "@/lib/server/email-ai";
import { FundedAmount } from "@/components/submission-forms";
import { columnOf } from "@/lib/contracts-stages";
import { summarise } from "@/lib/submissions/model";
import { Board } from "@/components/board-drag";
import { CheckContract } from "@/components/check-contract";
import { contractState } from "@/lib/deals/contract";
import type { Row } from "@/types";

/** The columns of the board: we ask the funder, the funder replies, the funder sends the contract to the merchant, then both sign. */
const COLS = [
  { key: "funder", title: "Sent to funder", hint: "Waiting for the funder's contract" },
  { key: "replied", title: "Funder replied", hint: "The funder answered our email" },
  { key: "merchant", title: "Sent to merchant", hint: "Contract is out, not fully signed" },
  { key: "done", title: "Fully signed", hint: "Both have signed" },
  { key: "funded", title: "Amount funded", hint: "Money has been paid" },
  { key: "declined", title: "Declined", hint: "The funder said no" },
] as const;
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const money = (v?: string) => { const n = Number((v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? `$${n.toLocaleString("en-US")}` : ""; };
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const label = (s: string) => (s === "Signed" ? "Signed" : s === "Viewed" ? "Opened" : s === "Sent" ? "Sent" : "Not sent");
const dot = (s: string) => (s === "Signed" ? "ok" : s === "Sent" || s === "Viewed" ? "wait" : "off");

/** Contracts: every funder submission on a board. */
export default async function Contracts({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  // new replies are fetched after the page is sent, so the board never waits for GoHighLevel; the auto refresh then shows them
  after(async () => {
    if (ghlConfigured()) await syncRepliesOnce(repo(), ghlClient()).catch((e) => console.error("reply sync failed", e instanceof Error ? e.message : e));
    await syncInboxOnce(repo()).catch((e) => console.error("inbox sync failed", e instanceof Error ? e.message : e));
  });
  const [subs, merchants, deals, log, emails] = await repo().listMany(["Lender_Submissions", "Merchants", "Deals", "Audit_Log", "Emails"]);
  const events = await repo().list("Submission_Events");
  const mname = (id: string) => merchants.find((m) => m.merchant_id === id)?.legal_name ?? id;
  // steps clicked on a deal page belong to the deal, so such a deal shows as one card
  const marks = new Map<string, ReturnType<typeof contractState>>();
  for (const id of new Set(log.filter((l) => l.entity_type === "contract_tracking").map((l) => l.entity_id))) {
    const state = contractState(log.filter((l) => l.entity_type === "contract_tracking" && l.entity_id === id) as never);
    if (Object.keys(state).length && deals.some((d) => d.deal_id === id)) marks.set(id, state);
  }
  const marked: Row[] = [...marks].map(([id, m]) => {
    const own = subs.filter((x) => x.deal_id === id);
    return { submission_id: `deal-${id}`, deal_id: id, merchant_id: deals.find((d) => d.deal_id === id)!.merchant_id, lender_name: own.length === 1 ? own[0].lender_name : "Funder not recorded",
      email_sent_date: own.map((x) => x.email_sent_date).filter(Boolean).sort()[0] ?? "", contract_status: m.funder_signed !== undefined ? "Signed" : "Not Sent", contract_signed_at: m.funder_signed ?? "", merchant_contract_status: m.merchant_signed !== undefined ? "Signed" : m.sent !== undefined ? "Sent" : "Not Sent",
      merchant_contract_sent_at: m.sent ?? "", merchant_contract_signed_at: m.merchant_signed ?? "", updated_at: m.funder_signed ?? m.merchant_signed ?? m.sent ?? "", board_stage: own.length === 1 ? own[0].board_stage ?? "" : "", board_note: own.length === 1 ? own[0].board_note ?? "" : "" };
  });
  const items = [...marked, ...subs.filter((x) => !marks.has(x.deal_id))].map((s: Row) => {
    const funder = s.contract_status || "Not Sent", merchant = s.merchant_contract_status || "Not Sent";
    // the newest email the funder (not the merchant) sent us about this card
    const reply = emails.filter((e) => e.direction === "received" && e.from_name === s.lender_name && (s.submission_id.startsWith("deal-") ? e.deal_id === s.deal_id : e.submission_id === s.submission_id)).sort((a, b) => (b.email_date ?? "").localeCompare(a.email_date ?? ""))[0];
    const own = s.submission_id.startsWith("deal-") ? subs.filter((x) => x.deal_id === s.deal_id) : [s];
    const row = own.length === 1 ? { ...s, submission_id: own[0].submission_id } : s, sum = summarise(row, events);
    return { s, funder, merchant, reply, fundId: own.length === 1 ? own[0].submission_id : "", funded: money(sum.values.funded_amount) || sum.values.funded_amount || "",
      col: columnOf(row, events, Boolean(reply)), merchantName: mname(s.merchant_id), amount: money(deals.find((d) => d.deal_id === s.deal_id)?.requested_amount) };
  }).filter((x) => !q || `${x.merchantName} ${x.s.lender_name} ${x.s.deal_id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.s.updated_at ?? "").localeCompare(a.s.updated_at ?? ""));

  return <div className="dash"><AutoRefresh />
    <div className="dash-head"><h1>Contracts</h1></div>
    <div className="cb-bar">
      <p className="fm-s">We request the contract from the <b>funder</b>. When the funder replies, the card moves to <b>Funder replied</b>. The funder sends it to the <b>merchant</b>. It is done when both have signed, then <b>Amount funded</b>, or <b>Declined</b> if the funder says no. Cards move when an email clearly says so, or you can drag them.</p>
      <CheckContract className="cb-go" /><form action="/contracts"><input name="q" defaultValue={q} placeholder="Search merchant, funder or deal…" className="input" /></form>
    </div>
    <Board columns={COLS.map((c) => ({ ...c, cards: items.filter((x) => x.col === c.key).map(({ s, funder, merchant, reply, merchantName, amount, fundId, funded }) => ({ id: s.submission_id, body: <>
        <div className="cb-c1"><span className="cb-av">{initials(merchantName)}</span><div><Link href={`/deals/${encodeURIComponent(s.deal_id)}`}><b>{merchantName}</b></Link><small>{s.lender_name}{amount ? ` · ${amount}` : ""}</small></div></div>
        <div className="cb-sig">
          {/* emailing the funder from the deal already counts as sent to the funder */}
          <div className={`cb-s ${funder === "Not Sent" && s.email_sent_date ? "wait" : dot(funder)}`}><i /><span>Funder</span><b>{funder === "Signed" ? "Signed" : merchant === "Signed" ? "Not signed yet" : reply ? "Replied" : funder === "Not Sent" && s.email_sent_date ? "Email sent" : label(funder)}</b><small>{day(s.contract_signed_at || reply?.email_date || s.contract_sent_at || s.email_sent_date)}</small></div>
          <div className={`cb-s ${dot(merchant)}`}><i /><span>Merchant</span><b>{merchant !== "Not Sent" ? label(merchant) : "Waiting"}</b><small>{merchant === "Not Sent" && reply ? "For the funder to message the merchant" : day(s.merchant_contract_signed_at || s.merchant_contract_sent_at)}</small></div>
        </div>
        {c.key === "funded" && fundId && <div className="cb-fund"><span>Funded</span> <FundedAmount submissionId={fundId} value={funded} /></div>}
        {merchant === "Signed" && funder !== "Signed" ? <p className="cb-reply"><b>Merchant signed.</b> Waiting for the funder to sign.</p> : reply && <p className="cb-reply"><b>{AI_TYPES[reply.ai_type as keyof typeof AI_TYPES] ?? "Reply"}:</b> {reply.ai_summary || (reply.body_text ?? "").slice(0, 100)}</p>}
        <div className="cb-f"><Link href="/emails" className="cb-l">Open conversation</Link>{!s.submission_id.startsWith("deal-") && funder !== "Not Sent" && merchant !== "Signed" && <CheckContract submissionId={s.submission_id} className="cb-l" />}</div>
        {s.board_note && <p className="cb-note">{s.board_note}</p>}
      </> })) }))} />
  </div>;
}
