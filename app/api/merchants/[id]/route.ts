import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { merchantFields } from "@/lib/server/validation";
import { notFound } from "@/lib/server/errors";
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  await requireSchema(repo());
  const { id } = await ctx.params;
  const input = await body(req, z.object({ ...merchantFields, expectedUpdatedAt: z.string() }));
  const { expectedUpdatedAt, ...fields } = input;
  const r = repo(), old = await r.get("Merchants", id);
  if (!old) throw notFound("Merchant");
  // only send fields that changed, so untouched optional columns are not required
  const set = Object.fromEntries(Object.entries(fields).filter(([k, v]) => (old[k] ?? "") !== v));
  if (!Object.keys(set).length) return { ok: true };
  const hasStamp = "updated_at" in old;
  await r.update("Merchants", [{ id, set: { ...set, ...(hasStamp ? { updated_at: new Date().toISOString() } : {}) }, expect: hasStamp ? { updated_at: expectedUpdatedAt } : undefined }]);
  await audit(r, actorOf(req), [{ merchant_id: id, entity_type: "merchant", entity_id: id, action: "updated", old_value: JSON.stringify(Object.fromEntries(Object.keys(set).map((k) => [k, old[k] ?? ""]))), new_value: JSON.stringify(set) }]);
});
