import type { DataStore } from "@/lib/data/store";
import { requireSchema } from "@/lib/data/ready";
import { randomId, stableId } from "@/lib/ids";
import { hasPlaceholder, toHtml, validEmail } from "@/lib/outreach/template";
import { audit } from "./audit";
import { recordOutreachEmail } from "./emails";
import { syncMerchantContact } from "./ghl-contact";
import { FIELDS, lenderFor } from "@/lib/ghl/fields";
import { referenceData } from "./reference";
import { upsertDealOpportunity } from "./ghl-opportunity";
import { AppError, notFound } from "./errors";
import { ghlConfig, type Ghl } from "./ghl";
import type { FileStore } from "@/lib/google-drive/drive";

export interface OutreachInput { dealId: string; lenderKey: string; lenderName: string; group: "b2" | "alex"; to: string; subject: string; body: string; resend?: boolean; actor: string }

/** Makes or updates the lender's contact with its details: which merchant we last sent, how many, its list, its own limits, phone and website. */
async function lenderContact(repo: DataStore, ghl: Ghl, i: OutreachInput, to: string, merchantId: string, merchantContactId: string) {
  const base = { email: to, name: i.lenderName, companyName: i.lenderName, tags: ["Lender"] };
  try {
    const [ref, past] = [await referenceData(repo), await repo.find("Lender_Outreach", { lender_key: i.lenderKey })];
    const funder = ref.funders.find((f) => f.funder_id === i.lenderKey || f.name === i.lenderName) as Record<string, string> | undefined;
    const criteria = ref.lenders.find((l) => l.lender_id === i.lenderKey || l.lender_name === i.lenderName) as unknown as Record<string, string> | undefined;
    // every merchant and deal this lender was emailed about, oldest first, each once (a resend adds nothing)
    const sentRows = [...past.filter((r) => r.status === "sent").sort((x, y) => (x.sent_at ?? "").localeCompare(y.sent_at ?? "")), { merchant_id: merchantId, deal_id: i.dealId }];
    const deals = [...new Set(sentRows.map((r) => r.deal_id))], mids = [...new Set(sentRows.map((r) => r.merchant_id))];
    const merchants = await Promise.all(mids.map(async (id) => { const m = await repo.get("Merchants", id), o = (await repo.find("Applicants", { merchant_id: id }))[0], mail = (o?.email || m?.email || "").trim(); return `${m?.legal_name ?? id}${mail ? ` <${mail}>` : ""}`; }));
    // a link to each merchant's GoHighLevel contact, so the lender's card points back to the people we asked for funding
    const links = (await Promise.all(mids.map(async (id) => { const c = id === merchantId ? merchantContactId : (await repo.get("Merchants", id))?.ghl_contact_id ?? ""; return c ? `https://app.gohighlevel.com/v2/location/${ghlConfig().locationId}/contacts/detail/${c}` : ""; }))).filter(Boolean);
    const facts = { merchantLinks: links, key: i.lenderKey, group: i.group, merchants, deals, funder, criteria };
    const ids = await ghl.customFieldIds(), fill = (isNew: boolean) => { const l = lenderFor(facts, isNew); return { standard: l.standard, customFields: FIELDS.filter((f) => ids[f.name] && l.custom[f.key]).map((f) => ({ id: ids[f.name], field_value: l.custom[f.key] })) }; };
    // the status starts at "Email Sent" only for a brand-new lender contact, so a lender that has moved on keeps its status
    const first = await ghl.upsertContact({ ...base, ...fill(false) });
    if (first.isNew) await ghl.upsertContact({ ...base, ...fill(true) });
    return first;
  } catch (e) {
    console.error("lender details failed, sending with the basic contact", e instanceof Error ? e.message : e);
    return ghl.upsertContact(base);
  }
}

/**
 * Sends one request email to one lender through GoHighLevel, after the person pressed Send, and records it either way.
 * The lender becomes (or updates) a GoHighLevel contact tagged "Lender", so the reply lands in the same conversation.
 */
/** The bank statements uploaded with the deal, each file once. */
export async function dealStatements(repo: DataStore, dealId: string) {
  const seen = new Set<string>();
  return (await repo.find("Statements", { deal_id: dealId })).filter((s) => { const k = s.file_sha256 || s.drive_file_id; if (!s.drive_file_id || !k || seen.has(k)) return false; seen.add(k); return true; });
}

export async function sendOutreach(repo: DataStore, ghl: Ghl, from: string, i: OutreachInput, store?: FileStore) {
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
    const merchantContact = await syncMerchantContact(repo, ghl, deal.merchant_id, { contract_lender_name: i.lenderName, contract_lender_email: to }).catch((e) => { console.error("merchant contact sync failed", e instanceof Error ? e.message : e); return null; });
    // the lender is also a contact (tagged "Lender"), so the email goes out and the reply lands in its own conversation
    const contact = await lenderContact(repo, ghl, i, to, deal.merchant_id, merchantContact && "id" in merchantContact ? merchantContact.id : "");
    // every bank statement uploaded with the deal goes with the email; if one cannot be attached nothing is sent, so a funder never gets a file-less request
    const stmts = store ? await dealStatements(repo, i.dealId) : [], urls: string[] = [];
    for (const s of stmts) {
      const name = (s.pdf_filename || `${s.statement_id}.pdf`).replace(/[^\w.\- ]+/g, "_");
      try { urls.push((await ghl.uploadFile(name, await store!.get(s.drive_file_id), "application/pdf")).url); }
      catch (e) { throw new AppError(`The email was NOT sent: the bank statement "${s.pdf_filename}" could not be attached (${e instanceof Error ? e.message : e}). Try again.`, 502); }
    }
    const sent = await ghl.sendEmail({ contactId: contact.id, to, subject, html: toHtml(body), from, attachments: urls });
    // GoHighLevel accepts the message first and may fail it a moment later (for example an expired email service), so look at the result
    let after = await ghl.emailStatus(sent.messageId);
    for (let k = 0; k < 3 && (!after || !after.status || after.status === "pending"); k++) { await new Promise((r) => setTimeout(r, 1200)); after = await ghl.emailStatus(sent.messageId); }
    if (after?.status === "failed") throw new AppError(`GoHighLevel could not send the email: ${after.error || "no reason given"}. Fix it in GoHighLevel (Settings, Email Services) and try again.`, 502);
    await repo.create("Lender_Outreach", [{ ...row, status: "sent", ghl_contact_id: contact.id, ghl_conversation_id: sent.conversationId, ghl_message_id: sent.messageId, error: "" }]);
    // the email really went out: put the deal in the b2system pipeline (a problem here must not undo the send)
    if (merchantContact && "id" in merchantContact) await upsertDealOpportunity(repo, ghl, i.dealId, merchantContact.id).catch((e) => console.error("opportunity sync failed", e instanceof Error ? e.message : e));
    const rec = await recordOutreachEmail(repo, { ...row, status: "sent", ghl_conversation_id: sent.conversationId, ghl_message_id: sent.messageId, error: "" }, from).catch((e) => { console.error("email record failed", e); return null; });
    // the Emails page lists what went with the email
    if (rec && stmts.length) await repo.create("Email_Attachments", stmts.map((s) => ({ attachment_id: stableId("ATT", rec.email_id, s.statement_id), email_id: rec.email_id, filename: s.pdf_filename, mime_type: "application/pdf", size_bytes: "", kind: "bank statement", statement_id: s.statement_id, drive_file_id: s.drive_file_id, drive_link: s.drive_link, created_at: new Date().toISOString() }))).catch((e) => console.error("attachments not recorded", e instanceof Error ? e.message : e));
    // remember the GoHighLevel ids on this lender submission (only empty cells are filled)
    const subId = stableId("SUB", i.dealId, i.lenderKey), sub = await repo.get("Lender_Submissions", subId);
    if (sub) {
      const want: Record<string, string> = { ghl_funder_contact_id: (await repo.list("Merchants")).some((m) => m.ghl_contact_id === contact.id) ? "" : contact.id, ghl_merchant_contact_id: merchantContact && "id" in merchantContact ? merchantContact.id : "", ghl_opportunity_id: (await repo.get("Deals", i.dealId))?.ghl_opportunity_id ?? "", funder_email: to, email_sent_date: row.sent_at.slice(0, 10), submission_date: row.sent_at.slice(0, 10) };
      const fill = Object.fromEntries(Object.entries(want).filter(([k, v]) => v && !sub[k]));
      if (Object.keys(fill).length) await repo.update("Lender_Submissions", [{ id: subId, set: fill }]).catch((e) => console.error("submission ids not saved", e instanceof Error ? e.message : e));
    }
    await audit(repo, i.actor, [{ merchant_id: deal.merchant_id, entity_type: "outreach", entity_id: row.outreach_id, action: "email sent", new_value: `${i.lenderName} <${to}>` }]);
    return { status: "sent" as const, outreachId: row.outreach_id, conversationId: sent.conversationId };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await repo.create("Lender_Outreach", [{ ...row, status: "failed", ghl_contact_id: "", ghl_conversation_id: "", ghl_message_id: "", error: error.slice(0, 500) }]).catch(() => undefined);
    await recordOutreachEmail(repo, { ...row, status: "failed", ghl_conversation_id: "", ghl_message_id: "", error: error.slice(0, 500) }, from).catch(() => undefined);
    throw e;
  }
}
