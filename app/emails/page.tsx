import Link from "next/link";
import { after } from "next/server";
import { repo } from "@/lib/server/context";
import { ghlClient, ghlConfig, ghlConfigured } from "@/lib/server/ghl";
import { syncRepliesOnce } from "@/lib/server/emails";
import { syncInboxOnce } from "@/lib/server/inbox";
import { AI_TYPES } from "@/lib/server/email-ai";
import { SendContract } from "@/components/send-contract";
import { bytes, ghlLink } from "@/lib/emails/view";
import { AutoRefresh } from "@/components/auto-refresh";
import { ScrollEnd } from "@/components/scroll-end";
import type { Row } from "@/types";

const at = (e: Row) => e.email_date ?? "";
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
const plain = (e: Row) => (e.body_text || (e.body_html ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+\n/g, "\n").trim();
const who = (e: Row) => (e.direction === "received" ? e.from_name || e.from_email : e.lender_name || e.to_name || e.to_email) || "Unknown";
const listTime = (iso: string) => { if (!iso) return ""; const d = new Date(iso); return sameDay(d, new Date()) ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
const dayLabel = (iso: string) => { const d = new Date(iso), t = new Date(); return sameDay(d, t) ? "Today" : sameDay(d, new Date(+t - 864e5)) ? "Yesterday" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== t.getFullYear() ? { year: "numeric" } : {}) }); };

const email = (v?: string) => (v ?? "").match(/[^\s<>,;"]+@[^\s<>,;"]+/)?.[0].toLowerCase() ?? "";

/** Inbox: one conversation per deal. The funder's and the merchant's messages are together, each marked with who wrote it. */
export default async function Emails({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c = "" } = await searchParams;
  // new replies are fetched after the page is sent, so it never waits for GoHighLevel; the auto refresh then shows them
  after(async () => {
    if (ghlConfigured()) await syncRepliesOnce(repo(), ghlClient()).catch((e) => console.error("reply sync failed", e instanceof Error ? e.message : e));
    await syncInboxOnce(repo()).catch((e) => console.error("inbox sync failed", e instanceof Error ? e.message : e));
  });
  const [all, atts, merchants, applicants] = await repo().listMany(["Emails", "Email_Attachments", "Merchants", "Applicants"]);
  const isMerchant = (e: Row) => [...merchants, ...applicants].some((p) => p.merchant_id === e.merchant_id && email(p.email) && email(p.email) === email(e.from_email));
  const role = (e: Row) => (e.direction !== "received" ? "You" : isMerchant(e) ? "Merchant" : "Funder");
  const sender = (e: Row) => (e.direction !== "received" ? e.from_name || "You" : (isMerchant(e) ? e.merchant_name : e.lender_name) || e.from_email);
  const groups = new Map<string, Row[]>(), seen = new Set<string>();
  for (const e of all) { if (seen.has(e.email_id)) continue; seen.add(e.email_id); const k = e.deal_id || e.thread_id || e.email_id; groups.set(k, [...(groups.get(k) ?? []), e]); }
  const threads = [...groups.entries()].map(([id, mail]) => ({ id, mail: mail.sort((a, b) => at(a).localeCompare(at(b))) })).sort((a, b) => at(b.mail[b.mail.length - 1]).localeCompare(at(a.mail[a.mail.length - 1])));
    const open = threads.find((t) => t.mail.some((e) => e.email_id === c || e.thread_id === c)) ?? threads[0];
  const days = open ? open.mail.reduce<{ day: string; mail: Row[] }[]>((acc, e) => { const day = dayLabel(at(e)), last = acc[acc.length - 1]; if (last?.day === day) last.mail.push(e); else acc.push({ day, mail: [e] }); return acc; }, []) : [];
  const head = open?.mail[open.mail.length - 1];
  const submission = head?.submission_id ? await repo().get("Lender_Submissions", head.submission_id) : undefined;
  const original = head ? ghlLink(ghlConfig().locationId, head.provider_conversation_id) : "";

  return <div className="inbox"><AutoRefresh />
    <aside className="ib-list"><h2>Emails</h2>
      {threads.length ? threads.map((t) => { const last = t.mail[t.mail.length - 1], name = last.merchant_name || who(last), funders = [...new Set(t.mail.map((e) => e.lender_name).filter(Boolean))].join(", "); return <Link key={t.id} href={`/emails?c=${encodeURIComponent(t.mail[0].email_id)}`} className={`ib-row${open?.id === t.id ? " on" : ""}`}>
        <span className="ib-av">{initials(name)}</span><span className="ib-t"><b>{name}</b><small>Merchant and {funders || "funder"}</small><small>{role(last)}: {plain(last).replace(/\s+/g, " ").slice(0, 70)}</small></span><time>{listTime(at(last))}</time></Link>; })
        : <div className="m" style={{ padding: 16 }}>No emails yet. Emails you send from a deal show here.</div>}</aside>
    <section className="ib-view">
      {open && head ? <>
        <header className="ib-h"><span className="ib-av">{initials(head.merchant_name || who(head))}</span><div><b>{head.merchant_name || who(head)} · {head.lender_name}</b><small>{[head.merchant_id && <Link key="m" href={`/merchants/${encodeURIComponent(head.merchant_id)}`}>{head.merchant_name}</Link>, head.deal_id && <Link key="d" href={`/deals/${encodeURIComponent(head.deal_id)}`}>{head.deal_name}</Link>].filter(Boolean).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, " · ", x] : [x]), [])}</small></div>{open.mail.some((e) => e.direction === "received") && head.submission_id && <SendContract submissionId={head.submission_id} status={submission?.contract_status} />}{original && <a className="chip" href={original} target="_blank">Open in GoHighLevel</a>}</header>
        <ScrollEnd id={open.id} className="ib-msgs">{days.map((d) => <div key={d.day}><div className="ib-day"><span>{d.day}</span></div>
          {d.mail.map((e) => <article key={e.email_id} className={`ib-msg ${e.direction}`}>
            <div className="ib-sub"><b>{e.subject || "(no subject)"}</b></div>
            <div className="ib-body"><span className="ib-av sm">{initials(sender(e))}</span>
              <div className="ib-c"><div className="ib-top"><b>{sender(e)}</b><em className={`ib-role ${role(e).toLowerCase()}`}>{role(e)}</em><span className="m"> to {e.direction === "received" ? e.to_email : e.to_email}{e.cc ? `, cc ${e.cc}` : ""}</span><time>{new Date(at(e)).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</time></div>
                {e.status === "failed" ? <div className="ib-fail">⚠ Failed{e.error ? `: ${e.error}` : ""}</div> : e.status !== "sent" && e.status !== "received" && <div className="m">{e.status}</div>}
                {e.ai_type && <div className="ib-ai"><b>AI: {AI_TYPES[e.ai_type as keyof typeof AI_TYPES] ?? e.ai_type}</b> {e.ai_summary}</div>}
                <div className="ib-text">{plain(e)}</div>
                {atts.filter((a) => a.email_id === e.email_id).map((a) => <a key={a.attachment_id} className="ib-att" href={`/api/emails/attachments/${encodeURIComponent(a.attachment_id)}`} target="_blank">📎 {a.filename} <small>{bytes(a.size_bytes)}</small></a>)}</div></div></article>)}</div>)}</ScrollEnd>
      </> : <div className="ib-empty">No conversation to show yet.</div>}
    </section></div>;
}
