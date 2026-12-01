import type { DataStore } from "@/lib/data/store";
import { requireSchema } from "@/lib/data/ready";
import { toTransaction } from "@/lib/google-sheets/records";
import { suggest } from "@/lib/transactions/classify";
import { LABEL } from "@/lib/transactions/categories";
import { stableId } from "@/lib/ids";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";
import { saveAnalysis } from "./deals";

export interface Correction { date: string; description: string; amount: number; direction: "credit" | "debit" }
/** Resolves a manual review. A correction adds the missing row, or fixes the flagged one. */
export async function resolveReview(repo: DataStore, input: { reviewId: string; action: "correct" | "confirm" | "dismiss"; correction?: Correction; actor: string }) {
  await requireSchema(repo);
  const review = await repo.get("Extraction_Reviews", input.reviewId);
  if (!review) throw notFound("Review");
  if (review.status !== "open") throw new AppError("This review is already resolved", 409);
  const deal = await repo.get("Deals", review.deal_id), statement = await repo.get("Statements", review.statement_id);
  if (!deal || !statement || deal.merchant_id !== review.merchant_id || statement.deal_id !== deal.deal_id) throw new AppError("Review has conflicting merchant, deal or statement IDs", 409);
  if (input.action === "confirm" && !review.tx_id) throw new AppError("There is no saved transaction to confirm. Correct or dismiss it.");
  const now = new Date().toISOString();
  let txId = review.tx_id;
  if (input.action === "correct") {
    const c = input.correction;
    if (!c) throw new AppError("Enter the corrected values");
    if (c.date < statement.period_start || c.date > statement.period_end) throw new AppError("Date is outside the statement period");
    const amount = c.direction === "credit" ? Math.abs(c.amount) : -Math.abs(c.amount);
    if (txId) {
      const old = await repo.get("Transactions", txId);
      if (!old || old.statement_id !== statement.statement_id) throw notFound("Transaction");
      // the extracted description is preserved
      await repo.update("Transactions", [{ id: txId, set: { date: c.date, amount, direction: c.direction, review_flag: "", updated_at: now } }]);
      await audit(repo, input.actor, [{ merchant_id: deal.merchant_id, entity_type: "transaction", entity_id: txId, action: "corrected", old_value: JSON.stringify(toTransaction(old)), new_value: JSON.stringify(c) }]);
    } else {
      txId = stableId("TX", review.review_id);
      const label = LABEL[suggest(c.description, amount).key];
      await repo.create("Transactions", [{ tx_id: txId, merchant_id: deal.merchant_id, deal_id: deal.deal_id, account_id: statement.account_id, statement_id: statement.statement_id,
        date: c.date, description: c.description, amount, direction: c.direction, pdf_page: review.pdf_page, category: label, classification: label, original_classification: label,
        extraction_confidence: "manual", source_text: review.source_text, created_at: now, updated_at: now }]);
      const count = (await repo.find("Transactions", { statement_id: statement.statement_id })).length;
      await repo.update("Statements", [{ id: statement.statement_id, set: { tx_count: count } }]);
    }
  }
  const status = input.action === "correct" ? "corrected" : input.action === "confirm" ? "confirmed" : "dismissed";
  await repo.update("Extraction_Reviews", [{ id: review.review_id, expect: { status: "open" }, set: { status, tx_id: txId, corrected_json: input.correction ? JSON.stringify(input.correction) : "", reviewed_by: input.actor, reviewed_at: now } }]);
  await audit(repo, input.actor, [{ merchant_id: deal.merchant_id, entity_type: "extraction_review", entity_id: review.review_id, action: status }]);
  await saveAnalysis(repo, deal.deal_id, input.actor);
  return { status, txId };
}
