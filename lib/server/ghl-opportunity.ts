import type { DataStore } from "@/lib/data/store";
import { parseAmount } from "@/lib/outreach/template";
import type { Ghl } from "./ghl";

export const PIPELINE = "b2system pipeline";
/** The stages of the b2system pipeline, in order. */
export const STAGES = ["Email Sent", "Contract Sent", "Contract Viewed", "Contract Signed", "Approved / Funded", "Declined"] as const;

/**
 * One GoHighLevel opportunity per merchant contact in the b2system pipeline. It is created in "Email Sent" the first time an email
 * goes out for the merchant. After that it is only found and refreshed, never duplicated and never moved back by us:
 * the stage changes by hand (or by later contract events).
 */
export async function upsertDealOpportunity(repo: DataStore, ghl: Ghl, dealId: string, contactId: string): Promise<{ id: string; created: boolean } | { skipped: string }> {
  const [deal, pipeline] = [await repo.get("Deals", dealId), await ghl.pipeline(PIPELINE)];
  if (!deal) return { skipped: "deal not found" };
  if (!pipeline) return { skipped: `the "${PIPELINE}" pipeline is not in GoHighLevel` };
  const merchant = await repo.get("Merchants", deal.merchant_id), name = merchant?.legal_name ?? "Merchant", value = parseAmount(deal.requested_amount ?? "");
  const existing = await ghl.findOpportunity({ pipelineId: pipeline.id, contactId });
  if (existing) { await ghl.updateOpportunity(existing.id, { name, value }); await repo.update("Deals", [{ id: dealId, set: { ghl_opportunity_id: existing.id } }]); return { id: existing.id, created: false }; }
  const stageId = pipeline.stages[STAGES[0]]; if (!stageId) return { skipped: `the stage "${STAGES[0]}" is missing in the pipeline` };
  const { id } = await ghl.createOpportunity({ pipelineId: pipeline.id, stageId, contactId, name, value });
  await repo.update("Deals", [{ id: dealId, set: { ghl_opportunity_id: id } }]);
  return { id, created: true };
}
