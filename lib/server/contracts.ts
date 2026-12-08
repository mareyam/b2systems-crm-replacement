import type { DataStore } from "@/lib/data/store";
import { FIELDS, contractFor } from "@/lib/ghl/fields";
import { parseAmount } from "@/lib/outreach/template";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";
import type { Ghl } from "./ghl";
import { syncMerchantContact } from "./ghl-contact";
import { PIPELINE, stageId, upsertDealOpportunity } from "./ghl-opportunity";
import type { Row } from "@/types";

/** The existing GoHighLevel template and the user who sends it. Both can be overridden in the server settings. */
export const contractSettings = () => ({ templateId: process.env.GHL_CONTRACT_TEMPLATE_ID?.trim() || "6b12f8b885ad60080f5a8ba9", userId: process.env.GHL_CONTRACT_USER_ID?.trim() || "W4UQwXETKLN3HuZuFh2n" });

type Doc = { status: string; recipients: { id: string; email: string; order: number; primary: boolean; done: boolean }[] };
/** What must be true of a draft before it is sent: it is still a draft and its one signer is exactly the person we mean. */
export function checkContract(doc: Doc, signerContactId: string): string[] {
  const out: string[] = [];
  if (doc.status !== "draft") out.push(`the document is "${doc.status}", not a draft`);
  if (doc.recipients.length !== 1) out.push(`it has ${doc.recipients.length} signers instead of 1 (remove the second signer from the template)`);
  else if (doc.recipients[0].id !== signerContactId) out.push("its signer is not the right contact");
  return out;
}

export type Role = "funder" | "merchant";
/** The sheet columns of each of the two contracts of a submission. The funder's are the original contract_* columns. */
const COL = {
  funder: { id: "contract_document_id", status: "contract_status", sent: "contract_sent_at", viewed: "contract_viewed_at", signed: "contract_signed_at" },
  merchant: { id: "merchant_contract_document_id", status: "merchant_contract_status", sent: "merchant_contract_sent_at", viewed: "merchant_contract_viewed_at", signed: "merchant_contract_signed_at" },
} as const;
const RANK = ["Not Sent", "Sent", "Viewed", "Signed"];
const inFlight = new Set<string>();

/** Which stage of the b2system pipeline a submission's two contracts put the deal in. */
const stageFor = (funder: string, merchant: string) => (funder === "Signed" && merchant === "Signed" ? "Contract Signed" : [funder, merchant].includes("Viewed") ? "Contract Viewed" : "Contract Sent");
async function moveStage(repo: DataStore, ghl: Ghl, dealId: string, stage: string) {
  const deal = await repo.get("Deals", dealId), pipeline = await ghl.pipeline(PIPELINE), id = pipeline && stageId(pipeline.stages, stage === "Contract Viewed" ? "Contract Sent" : stage);
  if (deal?.ghl_opportunity_id && id) await ghl.moveOpportunity(deal.ghl_opportunity_id, id);
}

/**
 * Sends the contract of ONE lender submission to ONE signer (the funder, or later the merchant). What the contract says comes from the
 * submission: it is written onto the signer's contact first, because GoHighLevel fills a document from the contact it is sent to.
 * A draft is made and checked; it is sent only when its one signer is the right contact.
 */
export async function sendSubmissionContract(repo: DataStore, ghl: Ghl, submissionId: string, role: Role, actor: string) {
  if (inFlight.has(submissionId)) throw new AppError("A contract for this submission is being sent right now. Try again in a moment.", 409); // one send at a time per submission
  inFlight.add(submissionId);
  try {
    const sub = await repo.get("Lender_Submissions", submissionId); if (!sub) throw notFound("Lender submission");
    const c = COL[role];
    if (sub[c.id]) throw new AppError(`The ${role}'s contract was already sent for this submission (${sub[c.status] || "Sent"}).`, 409);
    if (role === "merchant" && sub.contract_status !== "Signed") throw new AppError("The funder has not signed yet, so the merchant's contract is not sent.", 409);
    const [deal, merchant] = [await repo.get("Deals", sub.deal_id), await repo.get("Merchants", sub.merchant_id)];
    if (!deal || !merchant || deal.merchant_id !== sub.merchant_id) throw new AppError("This submission does not match its deal and merchant.", 422);
    const owner = (await repo.find("Applicants", { merchant_id: sub.merchant_id }))[0];
    const merchantContact = await syncMerchantContact(repo, ghl, sub.merchant_id);
    if (!("id" in merchantContact)) throw new AppError("Add the owner's personal email or phone to the merchant first.", 422);
    // the funder's contact: saved on the submission, or else the one the email to this funder went out on (then it is saved)
    const sent = (await repo.find("Lender_Outreach", { deal_id: sub.deal_id, lender_key: sub.lender_key })).filter((o) => o.status === "sent" && o.ghl_contact_id).pop();
    const funderContact = sub.ghl_funder_contact_id || sent?.ghl_contact_id || "";
    if (role === "funder" && funderContact && !sub.ghl_funder_contact_id) await repo.update("Lender_Submissions", [{ id: submissionId, set: { ghl_funder_contact_id: funderContact } }]);
    const signer = role === "merchant" ? merchantContact.id : funderContact;
    if (!signer) throw new AppError("This lender has no GoHighLevel contact yet. Send it an email first.", 422);
    if (role === "funder" && (await repo.list("Merchants")).some((m) => m.ghl_contact_id === signer)) throw new AppError("The funder's contact is the same as a merchant's contact, so nothing was sent. Fix the funder contact first.", 422);
    const opp = await upsertDealOpportunity(repo, ghl, sub.deal_id, merchantContact.id, false);
    if (!("id" in opp)) throw new AppError(`There is no opportunity for this deal: ${opp.skipped}.`, 422);

    // the contract's details, from this submission, written onto the signer's contact
    const amount = parseAmount(deal.requested_amount ?? ""), today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const details = contractFor({ submissionId, dealId: sub.deal_id, merchant: merchant.legal_name, owner: [owner?.first_name, owner?.last_name].filter(Boolean).join(" "), address: [merchant.address, merchant.state].filter(Boolean).join(", "), amount: amount ? `$${amount.toLocaleString("en-US")}` : "", funder: sub.lender_name, date: today });
    const ids = await ghl.customFieldIds();
    await ghl.setContactFields(signer, FIELDS.filter((f) => f.key in details && ids[f.name] && details[f.key]).map((f) => ({ id: ids[f.name], field_value: details[f.key] })));

    const { templateId, userId } = contractSettings();
    const { documentId } = await ghl.createContract({ templateId, userId, contactId: signer, opportunityId: opp.id });
    const doc = await ghl.contract(documentId); if (!doc) throw new AppError("The contract draft could not be read back from GoHighLevel.", 502);
    const problems = checkContract(doc, signer);
    if (problems.length) throw new AppError(`The contract draft ${documentId} was NOT sent: ${problems.join("; ")}.`, 422);
    await ghl.sendContract({ documentId, userId });
    const now = new Date().toISOString();
    await repo.update("Lender_Submissions", [{ id: submissionId, set: { [c.id]: documentId, [c.status]: "Sent", [c.sent]: now, updated_at: now } }]);
    await moveStage(repo, ghl, sub.deal_id, stageFor(sub.contract_status || "Not Sent", role === "merchant" ? "Sent" : sub.merchant_contract_status || "Not Sent")).catch((e) => console.error("stage move failed", e instanceof Error ? e.message : e));
    await audit(repo, actor, [{ merchant_id: sub.merchant_id, entity_type: "contract", entity_id: documentId, action: `${role} contract sent`, new_value: role === "funder" ? sub.lender_name : merchant.legal_name }]);
    return { documentId, role, status: "Sent" as const };
  } finally { inFlight.delete(submissionId); }
}

/**
 * Reads the contracts' status from GoHighLevel's API (all submissions, or only one). It runs when someone presses "Check contract status".
 * "Signed" is set only when GoHighLevel says completed; a status never goes backwards. When the funder has signed, the merchant's
 * contract is sent automatically.
 */
export async function syncContractStatus(repo: DataStore, ghl: Ghl, onlySubmissionId = "") {
  let changed = 0;
  for (const sub of await repo.list("Lender_Submissions") as Row[]) {
    if (onlySubmissionId && sub.submission_id !== onlySubmissionId) continue;
    let funder = sub.contract_status || "Not Sent", merchant = sub.merchant_contract_status || "Not Sent", moved = false;
    for (const role of ["funder", "merchant"] as Role[]) {
      const c = COL[role], docId = sub[c.id], current = role === "funder" ? funder : merchant;
      if (!docId || current === "Signed") continue;
      const doc = await ghl.contract(docId); if (!doc) continue;
      const next = doc.status === "completed" ? "Signed" : doc.status === "viewed" ? "Viewed" : doc.status === "sent" ? "Sent" : "";
      if (!next || RANK.indexOf(next) <= RANK.indexOf(current)) continue;
      const now = new Date().toISOString(), stamp = next === "Signed" ? { [c.signed]: now } : next === "Viewed" ? { [c.viewed]: now } : {};
      await repo.update("Lender_Submissions", [{ id: sub.submission_id, set: { [c.status]: next, updated_at: now, ...stamp } }]);
      if (role === "funder") funder = next; else merchant = next;
      moved = true; changed++;
    }
    if (moved) await moveStage(repo, ghl, sub.deal_id, stageFor(funder, merchant)).catch((e) => console.error("stage move failed", e instanceof Error ? e.message : e));
    // the funder has signed: now the merchant's contract goes out
    if (funder === "Signed" && !sub.merchant_contract_document_id) {
      await sendSubmissionContract(repo, ghl, sub.submission_id, "merchant", "system").then(() => { changed++; }).catch((e) => console.error("merchant contract not sent", e instanceof Error ? e.message : e));
    }
  }
  return changed;
}
