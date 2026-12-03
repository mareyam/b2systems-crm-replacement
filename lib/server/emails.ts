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
