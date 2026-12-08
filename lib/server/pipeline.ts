import type { DataStore } from "@/lib/data/store";
import { STAGE_NAMES, columnOf, type Stage } from "@/lib/contracts-stages";
import { contractState } from "@/lib/deals/contract";
import { ghlClient, ghlConfigured, type Ghl } from "./ghl";
import { PIPELINE, stageId } from "./ghl-opportunity";

// a deal sent to several funders is as far as its best one; it is declined only when every funder declined
const ORDER: Stage[] = ["declined", "funder", "replied", "merchant", "done", "funded"];

/** Puts the deal's GoHighLevel opportunity in the same column as our board. Never breaks the action that asked for it. */
export async function syncPipeline(repo: DataStore, dealId: string, ghl?: Ghl) {
  try {
    if (!ghl && !ghlConfigured()) return;
    const deal = await repo.get("Deals", dealId);
    if (!deal?.ghl_opportunity_id) return;
    let subs = await repo.find("Lender_Submissions", { deal_id: dealId });
    if (!subs.length) return;
    const log = await repo.find("Audit_Log", { entity_type: "contract_tracking", entity_id: dealId }), marks = log.length ? contractState(log as never) : {};
    if (subs.length === 1 && Object.keys(marks).length) subs = [{ ...subs[0], contract_status: marks.funder_signed !== undefined ? "Signed" : "Not Sent", merchant_contract_status: marks.merchant_signed !== undefined ? "Signed" : marks.sent !== undefined ? "Sent" : "Not Sent" }];
    const events = await repo.find("Submission_Events", { deal_id: dealId }), emails = await repo.find("Emails", { deal_id: dealId });
    const cols = subs.map((s) => columnOf(s, events, emails.some((e) => e.direction === "received" && e.from_name === s.lender_name && e.submission_id === s.submission_id)));
    const col = cols.sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a))[0];
    const client = ghl ?? ghlClient(), pipeline = await client.pipeline(PIPELINE), id = pipeline && stageId(pipeline.stages, STAGE_NAMES[col]);
    if (id) await client.moveOpportunity(deal.ghl_opportunity_id, id);
    else console.error(`pipeline stage "${STAGE_NAMES[col]}" is missing in GoHighLevel`);
  } catch (e) { console.error("pipeline move failed", e instanceof Error ? e.message : e); }
}
