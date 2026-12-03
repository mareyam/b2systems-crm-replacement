import type { DataStore } from "@/lib/data/store";
import { validEmail } from "@/lib/outreach/template";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";
import type { Ghl } from "./ghl";
import { syncMerchantContact } from "./ghl-contact";
import { PIPELINE, upsertDealOpportunity } from "./ghl-opportunity";

/** The existing GoHighLevel template and the user who sends it. Both can be overridden in the server settings. */
export const contractSettings = () => ({ templateId: process.env.GHL_CONTRACT_TEMPLATE_ID?.trim() || "6b1028a3e0b58b20e82d5f41", userId: process.env.GHL_CONTRACT_USER_ID?.trim() || "W4UQwXETKLN3HuZuFh2n" });

type Doc = { status: string; recipients: { id: string; email: string; order: number; primary: boolean; done: boolean }[] };
/** What must be true of the draft before it is sent: the merchant signs first, the lender second, and the lender is the lender of THIS submission. */
export function checkContract(doc: Doc, merchantContactId: string, lenderEmail: string): string[] {
  const out: string[] = [], merchant = doc.recipients.find((r) => r.id === merchantContactId), lender = doc.recipients.find((r) => r.id !== merchantContactId && r.email.toLowerCase() === lenderEmail.toLowerCase());
  if (doc.status !== "draft") out.push(`the document is "${doc.status}", not a draft`);
  if (!merchant) out.push("the merchant is not a signer");
  if (!lender) out.push(`the lender (${lenderEmail}) is not a signer`);
  if (doc.recipients.length !== 2) out.push(`it has ${doc.recipients.length} signers instead of 2`);
  if (merchant && lender && !(merchant.order < lender.order)) out.push("the merchant does not sign before the lender (turn on the signing order in the template: merchant 1, lender 2)");
  return out;
}

const STAGE: Record<string, string> = { Sent: "Contract Sent", Viewed: "Contract Viewed", Signed: "Contract Signed" };
const RANK = ["Not Sent", "Sent", "Viewed", "Signed"];
const inFlight = new Set<string>();

async function moveStage(repo: DataStore, ghl: Ghl, dealId: string, status: string) {
  const deal = await repo.get("Deals", dealId), pipeline = await ghl.pipeline(PIPELINE), stage = pipeline?.stages[STAGE[status]];
  if (deal?.ghl_opportunity_id && stage) await ghl.moveOpportunity(deal.ghl_opportunity_id, stage);
}

/**
 * Sends the funding agreement for ONE lender submission. Merchant and deal come from that submission, never from the lender's email.
 * A draft is made first and checked; it is sent only if the merchant signs first and the lender is the second signer.
 */
export async function sendSubmissionContract(repo: DataStore, ghl: Ghl, submissionId: string, actor: string) {
  if (inFlight.has(submissionId)) throw new AppError("A contract is already being sent for this submission.", 409);
  inFlight.add(submissionId);
  try {
    const sub = await repo.get("Lender_Submissions", submissionId); if (!sub) throw notFound("Lender submission");
    if (sub.contract_document_id) throw new AppError(`A contract was already sent for this lender submission (${sub.contract_status || "Sent"}).`, 409);
    const [deal, merchant] = [await repo.get("Deals", sub.deal_id), await repo.get("Merchants", sub.merchant_id)];
    if (!deal || !merchant || deal.merchant_id !== sub.merchant_id) throw new AppError("This submission does not match its deal and merchant.", 422);
    const lenderEmail = (sub.funder_email || (await repo.find("Lender_Outreach", { deal_id: sub.deal_id, lender_key: sub.lender_key })).filter((o) => o.status === "sent").pop()?.to_email || "").trim();
    if (!validEmail(lenderEmail)) throw new AppError("This submission has no lender email.", 422);
    const contact = await syncMerchantContact(repo, ghl, sub.merchant_id, { contract_lender_name: sub.lender_name, contract_lender_email: lenderEmail });
    if (!("id" in contact)) throw new AppError("Add the owner's personal email or phone to the merchant first.", 422);
    const opp = await upsertDealOpportunity(repo, ghl, sub.deal_id, contact.id, false);
    if (!("id" in opp)) throw new AppError(`There is no opportunity for this deal: ${opp.skipped}.`, 422);
    const { templateId, userId } = contractSettings();
    const { documentId } = await ghl.createContract({ templateId, userId, contactId: contact.id, opportunityId: opp.id });
    const doc = await ghl.contract(documentId); if (!doc) throw new AppError("The contract draft could not be read back from GoHighLevel.", 502);
    const problems = checkContract(doc, contact.id, lenderEmail);
    if (problems.length) throw new AppError(`The contract draft ${documentId} was NOT sent: ${problems.join("; ")}.`, 422);
    await ghl.sendContract({ documentId, userId });
    const now = new Date().toISOString();
    await repo.update("Lender_Submissions", [{ id: submissionId, set: { contract_document_id: documentId, contract_status: "Sent", contract_sent_at: now, updated_at: now } }]);
    await moveStage(repo, ghl, sub.deal_id, "Sent").catch((e) => console.error("stage move failed", e instanceof Error ? e.message : e));
    await audit(repo, actor, [{ merchant_id: sub.merchant_id, entity_type: "contract", entity_id: documentId, action: "contract sent", new_value: `${sub.lender_name} <${lenderEmail}>` }]);
    return { documentId, status: "Sent" as const };
  } finally { inFlight.delete(submissionId); }
}

/** Reads each sent contract's status from GoHighLevel. "Signed" is set only when GoHighLevel says completed, and a status never goes backwards. */
export async function syncContractStatus(repo: DataStore, ghl: Ghl) {
  let changed = 0;
  for (const sub of await repo.list("Lender_Submissions")) {
    if (!sub.contract_document_id || sub.contract_status === "Signed") continue;
    const doc = await ghl.contract(sub.contract_document_id); if (!doc) continue;
    const next = doc.status === "completed" ? "Signed" : doc.status === "viewed" ? "Viewed" : doc.status === "sent" ? "Sent" : "";
    if (!next || RANK.indexOf(next) <= RANK.indexOf(sub.contract_status || "Not Sent")) continue;
    const now = new Date().toISOString(), stamp = next === "Signed" ? { contract_signed_at: now, contract_signed_ref: sub.contract_document_id } : next === "Viewed" ? { contract_viewed_at: now } : {};
    await repo.update("Lender_Submissions", [{ id: sub.submission_id, set: { contract_status: next, updated_at: now, ...stamp } }]);
    await moveStage(repo, ghl, sub.deal_id, next).catch((e) => console.error("stage move failed", e instanceof Error ? e.message : e));
    changed++;
  }
  return changed;
}

let running: Promise<number> | null = null, lastRun = 0;
/** One status check at a time, at most every 20 seconds (it runs whenever the Emails page opens). */
export function syncContractStatusOnce(repo: DataStore, ghl: Ghl): Promise<number> {
  if (running) return running;
  if (Date.now() - lastRun < 20_000) return Promise.resolve(0);
  running = syncContractStatus(repo, ghl).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}
