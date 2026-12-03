import type { DataStore } from "@/lib/data/store";
import { requireSchema } from "@/lib/data/ready";
import { randomId } from "@/lib/ids";
import { hasPlaceholder, toHtml, validEmail } from "@/lib/outreach/template";
import { audit } from "./audit";
import { recordOutreachEmail } from "./emails";
import { syncMerchantContact } from "./ghl-contact";
import { upsertDealOpportunity } from "./ghl-opportunity";
import { AppError, notFound } from "./errors";
import type { Ghl } from "./ghl";

export interface OutreachInput { dealId: string; lenderKey: string; lenderName: string; group: "b2" | "alex"; to: string; subject: string; body: string; resend?: boolean; actor: string }

/**
 * Sends one request email to one lender through GoHighLevel, after the person pressed Send, and records it either way.
 * The lender becomes (or updates) a GoHighLevel contact tagged "Lender", so the reply lands in the same conversation.
 */
export async function sendOutreach(repo: DataStore, ghl: Ghl, from: string, i: OutreachInput) {
  await requireSchema(repo);
  const deal = await repo.get("Deals", i.dealId); if (!deal) throw notFound("Deal");
  const to = i.to.trim(), subject = i.subject.trim(), body = i.body.trim();
  if (!validEmail(to)) throw new AppError("Enter a valid email address for the lender.", 422);
  if (!subject || !body) throw new AppError("The subject and the message cannot be empty.", 422);
  if (hasPlaceholder(subject) || hasPlaceholder(body)) throw new AppError("Fill in the [bracketed] parts of the email first.", 422);
  const prior = (await repo.find("Lender_Outreach", { deal_id: i.dealId, lender_key: i.lenderKey })).filter((r) => r.status === "sent" && r.to_email.toLowerCase() === to.toLowerCase());
  if (prior.length && !i.resend) throw new AppError(`An email to ${to} about this deal was already sent on ${prior[0].sent_at.slice(0, 10)}.`, 409);

  const row = { outreach_id: randomId("OUT"), merchant_id: deal.merchant_id, deal_id: i.dealId, lender_key: i.lenderKey, lender_name: i.lenderName, list: i.group, to_email: to, subject, body, sent_by: i.actor, sent_at: new Date().toISOString() };
  try {
    // the merchant is one GoHighLevel contact (the owner); a problem here must not stop the email to the lender
    const merchantContact = await syncMerchantContact(repo, ghl, deal.merchant_id).catch((e) => { console.error("merchant contact sync failed", e instanceof Error ? e.message : e); return null; });
    // the lender is also a contact (tagged "Lender"), so the email goes out and the reply lands in its own conversation
    const contact = await ghl.upsertContact({ email: to, name: i.lenderName, companyName: i.lenderName, tags: ["Lender"] });
    const sent = await ghl.sendEmail({ contactId: contact.id, to, subject, html: toHtml(body), from });
    // GoHighLevel accepts the message first and may fail it a moment later (for example an expired email service), so look at the result
    let after = await ghl.emailStatus(sent.messageId);
    for (let k = 0; k < 3 && (!after || !after.status || after.status === "pending"); k++) { await new Promise((r) => setTimeout(r, 1200)); after = await ghl.emailStatus(sent.messageId); }
    if (after?.status === "failed") throw new AppError(`GoHighLevel could not send the email: ${after.error || "no reason given"}. Fix it in GoHighLevel (Settings, Email Services) and try again.`, 502);
    await repo.create("Lender_Outreach", [{ ...row, status: "sent", ghl_contact_id: contact.id, ghl_conversation_id: sent.conversationId, ghl_message_id: sent.messageId, error: "" }]);
    // the email really went out: put the deal in the b2system pipeline (a problem here must not undo the send)
    if (merchantContact && "id" in merchantContact) await upsertDealOpportunity(repo, ghl, i.dealId, merchantContact.id).catch((e) => console.error("opportunity sync failed", e instanceof Error ? e.message : e));
    await recordOutreachEmail(repo, { ...row, status: "sent", ghl_conversation_id: sent.conversationId, ghl_message_id: sent.messageId, error: "" }, from).catch((e) => console.error("email record failed", e));
    await audit(repo, i.actor, [{ merchant_id: deal.merchant_id, entity_type: "outreach", entity_id: row.outreach_id, action: "email sent", new_value: `${i.lenderName} <${to}>` }]);
    return { status: "sent" as const, outreachId: row.outreach_id, conversationId: sent.conversationId };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await repo.create("Lender_Outreach", [{ ...row, status: "failed", ghl_contact_id: "", ghl_conversation_id: "", ghl_message_id: "", error: error.slice(0, 500) }]).catch(() => undefined);
    await recordOutreachEmail(repo, { ...row, status: "failed", ghl_conversation_id: "", ghl_message_id: "", error: error.slice(0, 500) }, from).catch(() => undefined);
    throw e;
  }
}
