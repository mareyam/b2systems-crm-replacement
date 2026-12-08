import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { AppError, notFound } from "@/lib/server/errors";
import { randomId } from "@/lib/ids";
import { syncDealSubmissions } from "@/lib/server/ghl-submission";
import { CONTRACT_EVENTS, STATUS_AFTER, contractState, nextEvent, type ContractEvent } from "@/lib/deals/contract";

/** Records (or undoes) one contract event for a deal and moves the deal's status to match. Nothing is sent to anyone. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { event, undo } = (await req.json().catch(() => ({}))) as { event?: ContractEvent; undo?: boolean };
  if (!event || !CONTRACT_EVENTS.includes(event)) throw new AppError("Unknown contract event");
  const r = repo(); await requireSchema(r);
  const deal = await r.get("Deals", id); if (!deal) throw notFound("Deal");
  const [log, subs] = await Promise.all([r.find("Audit_Log", { entity_type: "contract_tracking", entity_id: id }), r.find("Lender_Submissions", { deal_id: id })]);
  const state = contractState(log as never, subs as never);
  if (!undo && nextEvent(state) !== event) throw new AppError("The deal has changed. Refresh the page and try again.", 409);
  const actor = actorOf(req), now = new Date().toISOString();
  await audit(r, actor, [{ merchant_id: deal.merchant_id, entity_type: "contract_tracking", entity_id: id, action: undo ? `${event}:undo` : event, new_value: event }]);
  const before = CONTRACT_EVENTS.slice(0, CONTRACT_EVENTS.indexOf(event)).reverse().find((e) => state[e] !== undefined);
  const status = undo ? (before ? STATUS_AFTER[before] : "underwriting") : STATUS_AFTER[event];
  await r.update("Deals", [{ id, set: { status, updated_at: now } }]);
  await r.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id: id, merchant_id: deal.merchant_id, old_status: deal.status, new_status: status, changed_by: actor, changed_at: now, note: `Contract: ${event}${undo ? " undone" : ""}` }]);
  await syncDealSubmissions(r, id);
  return { status };
});
