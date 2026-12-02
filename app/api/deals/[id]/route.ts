import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { DEAL_STATUSES } from "@/lib/server/validation";
import { randomId } from "@/lib/ids";
import { notFound } from "@/lib/server/errors";
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  await requireSchema(repo());
  const { id } = await ctx.params;
  const input = await body(req, z.object({ status: z.enum(DEAL_STATUSES), expectedUpdatedAt: z.string(), note: z.string().max(500).optional() }));
  const r = repo(), old = await r.get("Deals", id);
  if (!old) throw notFound("Deal");
  await r.update("Deals", [{ id, set: { status: input.status, updated_at: new Date().toISOString() }, expect: { updated_at: input.expectedUpdatedAt } }]);
  const now = new Date().toISOString();
  await r.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id: id, merchant_id: old.merchant_id, old_status: old.status, new_status: input.status, changed_by: actorOf(req), changed_at: now, note: input.note ?? "" }]);
  await audit(r, actorOf(req), [{ merchant_id: old.merchant_id, entity_type: "deal", entity_id: id, action: "status changed", old_value: old.status, new_value: input.status }]);
});
