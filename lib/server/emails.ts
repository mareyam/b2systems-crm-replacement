import type { DataStore } from "@/lib/data/store";
import { stableId } from "@/lib/ids";
import { toHtml } from "@/lib/outreach/template";

export const EMAIL_STATUSES = ["draft", "sent", "delivered", "failed", "bounced"] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number] | "received";

/** One request per deal and lender. Created the first time an email about them is saved, then reused. */
export async function ensureSubmission(repo: DataStore, i: { merchant_id: string; deal_id: string; lender_key: string; lender_name: string }) {
  const submission_id = stableId("SUB", i.deal_id, i.lender_key), now = new Date().toISOString();
  await repo.create("Lender_Submissions", [{ submission_id, merchant_id: i.merchant_id, deal_id: i.deal_id, lender_key: i.lender_key, lender_name: i.lender_name, status: "open", created_at: now, updated_at: now }]);
  return submission_id;
}

/** The row sendOutreach writes to Lender_Outreach (the older email log). */
export interface OutreachRow { outreach_id: string; merchant_id: string; deal_id: string; lender_key: string; lender_name: string; to_email: string; subject: string; body: string; status: string; ghl_conversation_id: string; ghl_message_id: string; sent_by: string; sent_at: string; error: string }

/**
 * Saves one sent (or failed) outreach email in the Emails tab, linked to its merchant, deal, lender and submission.
 * The email id comes from the outreach id, so saving the same email twice never makes a second record.
 */
export async function recordOutreachEmail(repo: DataStore, o: OutreachRow, fromEmail: string, fromName = "") {
  const [merchant, deal] = await Promise.all([repo.get("Merchants", o.merchant_id), repo.get("Deals", o.deal_id)]);
  const submission_id = await ensureSubmission(repo, o);
  const email_id = stableId("EML", "outreach", o.outreach_id), now = new Date().toISOString();
  const status: EmailStatus = o.status === "sent" ? "sent" : "failed";
  const created = await repo.create("Emails", [{
    email_id, thread_id: o.ghl_conversation_id || stableId("THR", o.deal_id, o.lender_key, o.to_email.toLowerCase()), direction: "sent", status,
    from_name: fromName, from_email: fromEmail, to_name: o.lender_name, to_email: o.to_email, cc: "", bcc: "", subject: o.subject, body_text: o.body, body_html: toHtml(o.body),
    email_date: o.sent_at, merchant_id: o.merchant_id, merchant_name: merchant?.legal_name ?? "", lender_key: o.lender_key, lender_name: o.lender_name, deal_id: o.deal_id,
    deal_name: `${merchant?.legal_name ?? "Deal"} · ${deal?.deal_id ?? o.deal_id}`, submission_id, provider: "ghl", provider_message_id: o.ghl_message_id, provider_conversation_id: o.ghl_conversation_id,
    in_reply_to: "", error: o.error, created_by: o.sent_by, created_at: now, updated_at: now,
  }]);
  return { email_id, created: created > 0 };
}

/** Copies every email already logged in Lender_Outreach into Emails. Safe to run again: nothing is saved twice. */
export async function backfillOutreach(repo: DataStore, fromEmail: string, fromName = "") {
  let added = 0;
  for (const o of await repo.list("Lender_Outreach")) if ((await recordOutreachEmail(repo, o as unknown as OutreachRow, fromEmail, fromName)).created) added++;
  return added;
}

export const plainText = (html: string) => html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
/** Drops the quoted copy of our own email that a reply carries ("On ... wrote:"). */
export const replyOnly = (text: string) => { const t = plainText(text), i = t.search(/\n\s*On .{5,80}wrote:/i); return (i > 0 ? t.slice(0, i) : t).replace(/\n{3,}/g, "\n\n").trim(); };

/**
 * Pulls the lenders' replies out of GoHighLevel into Emails. Every conversation we started is looked at; a reply is saved once
 * (its id comes from the GHL message id) and keeps the merchant, deal, lender and submission of the email it answers.
 */
/** Email syncs wait for each other, so two of them never save the same message twice. */
export function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const g = globalThis as { mailQueue?: Promise<unknown> }, next = (g.mailQueue ?? Promise.resolve()).then(job);
  g.mailQueue = next.catch(() => {});
  return next;
}
let running: Promise<number> | null = null, lastRun = 0;
/** Runs one reply sync at a time and not more than every 20 seconds, so two page loads never save the same reply twice. */
export function syncRepliesOnce(repo: DataStore, ghl: Parameters<typeof syncReplies>[1]): Promise<number> {
  if (running) return running;
  if (Date.now() - lastRun < 20_000) return Promise.resolve(0);
  running = oneAtATime(() => syncReplies(repo, ghl)).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}

export async function syncReplies(repo: DataStore, ghl: { inboundEmails(c: string): Promise<{ id: string; from: string; to: string; subject: string; html: string; date: string }[]> }) {
  let added = 0; const done = new Set<string>();
  for (const o of await repo.list("Lender_Outreach")) {
    const conv = o.ghl_conversation_id; if (o.status !== "sent" || !conv || done.has(conv)) continue; done.add(conv);
    const [merchant, deal, submission_id] = [await repo.get("Merchants", o.merchant_id), await repo.get("Deals", o.deal_id), stableId("SUB", o.deal_id, o.lender_key)];
    // the merchant can write in the same conversation, so the name follows the sender's address
    const mine = [merchant?.email, ...(await repo.find("Applicants", { merchant_id: o.merchant_id })).map((a) => a.email)].filter(Boolean).map((a) => a!.toLowerCase());
    for (const m of await ghl.inboundEmails(conv)) {
      if (o.sent_at && Date.parse(m.date) < Date.parse(o.sent_at)) continue; // older than what we sent
      const byMerchant = mine.some((a) => m.from.toLowerCase().includes(a));
      const now = new Date().toISOString(), text = replyOnly(m.html);
      const n = await repo.create("Emails", [{ email_id: stableId("EML", "in", m.id), thread_id: conv, direction: "received", status: "received", from_name: byMerchant ? merchant?.legal_name ?? "" : o.lender_name, from_email: m.from, to_name: "", to_email: m.to, cc: "", bcc: "", subject: m.subject, body_text: text, body_html: toHtml(text),
        email_date: m.date, merchant_id: o.merchant_id, merchant_name: merchant?.legal_name ?? "", lender_key: o.lender_key, lender_name: o.lender_name, deal_id: o.deal_id, deal_name: `${merchant?.legal_name ?? "Deal"} · ${deal?.deal_id ?? o.deal_id}`, submission_id,
        provider: "ghl", provider_message_id: m.id, provider_conversation_id: conv, in_reply_to: o.ghl_message_id, error: "", created_by: "ghl", created_at: now, updated_at: now }]);
      if (n > 0) { added++; const sub = await repo.get("Lender_Submissions", submission_id); if (sub && !sub.response_date) await repo.update("Lender_Submissions", [{ id: submission_id, set: { response_date: m.date.slice(0, 10) } }]); }
    }
  }
  return added;
}
