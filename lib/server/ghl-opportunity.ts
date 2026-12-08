import type { DataStore } from "@/lib/data/store";
import { parseAmount } from "@/lib/outreach/template";
import type { Ghl } from "./ghl";

export const PIPELINE = "b2system pipeline";
/** The stages of the b2system pipeline, in order. */
export const STAGES = ["Email Sent", "Contract Sent", "Contract Viewed", "Contract Signed", "Approved / Funded", "Declined"] as const;

// the stages were renamed to match our board; the earlier names still work until GoHighLevel is renamed
const EARLIER: Record<string, string> = { "Sent to funder": "Email Sent", "Funder replied": "Contract Viewed", "Sent to merchant": "Contract Sent", "Fully signed": "Contract Signed", "Amount funded": "Approved / Funded" };
/** The id of a stage, by its new name or its earlier one. */
export function stageId(stages: Record<string, string>, name: string): string | undefined {
  const now = Object.entries(EARLIER).find(([, old]) => old === name)?.[0] ?? name;
  return stages[now] ?? stages[EARLIER[now]];
}

/** "Merchant - $100,000": the name of the one opportunity of a funding deal. */
export const opportunityName = (merchant: string, amount: number | null) => (amount ? `${merchant} - $${amount.toLocaleString("en-US")}` : merchant);

/**
 * One GoHighLevel opportunity per funding deal, on the merchant's contact. It is looked for by the deal's saved id first, then among the
 * merchant contact's opportunities in our pipeline by name (skipping any already saved on another deal). Only if neither finds one is it
 * created, in "Email Sent". We never move the stage: that changes by hand or by contract events.
 * `touch` false leaves an existing opportunity completely alone (used by the one-time backfill).
 */
export async function upsertDealOpportunity(repo: DataStore, ghl: Ghl, dealId: string, contactId: string, touch = true): Promise<{ id: string; created: boolean } | { skipped: string }> {
  const [deal, pipeline] = [await repo.get("Deals", dealId), await ghl.pipeline(PIPELINE)];
  if (!deal) return { skipped: "deal not found" };
  if (!pipeline) return { skipped: `the "${PIPELINE}" pipeline is not in GoHighLevel` };
  const merchant = await repo.get("Merchants", deal.merchant_id), value = parseAmount(deal.requested_amount ?? ""), name = opportunityName(merchant?.legal_name ?? "Merchant", value);
  const refresh = async (id: string) => { if (touch) await ghl.updateOpportunity(id, { name, value }); };
  if (deal.ghl_opportunity_id) { await refresh(deal.ghl_opportunity_id); return { id: deal.ghl_opportunity_id, created: false }; }
  const taken = new Set((await repo.list("Deals")).map((d) => d.ghl_opportunity_id).filter(Boolean));
  const onContact = await ghl.findOpportunity({ pipelineId: pipeline.id, contactId });
  const found = onContact.find((o) => !taken.has(o.id) && (o.name === name || o.name === (merchant?.legal_name ?? "")));
  if (found) { await refresh(found.id); await repo.update("Deals", [{ id: dealId, set: { ghl_opportunity_id: found.id } }]); return { id: found.id, created: false }; }
  const first = stageId(pipeline.stages, STAGES[0]); if (!first) return { skipped: `the stage "${STAGES[0]}" is missing in the pipeline` };
  let id: string;
  try { ({ id } = await ghl.createOpportunity({ pipelineId: pipeline.id, stageId: first, contactId, name, value })); }
  catch (e) {
    // this account allows one opportunity per contact: use the contact's own one if no other deal holds it, and leave its details alone
    const free = onContact.find((o) => !taken.has(o.id));
    if (!free || !/duplicate opportunity/i.test(e instanceof Error ? e.message : "")) throw e;
    await repo.update("Deals", [{ id: dealId, set: { ghl_opportunity_id: free.id } }]);
    return { id: free.id, created: false };
  }
  await repo.update("Deals", [{ id: dealId, set: { ghl_opportunity_id: id } }]);
  return { id, created: true };
}
