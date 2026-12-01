import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { randomId } from "@/lib/ids";
import { notFound } from "@/lib/server/errors";
export const POST = handle(async (req) => {
  await requireSchema(repo());
  const input = await body(req, z.object({ merchant_id: z.string().min(1), source_ref: z.string().trim().max(300).default("") }));
  const r = repo();
  if (!(await r.get("Merchants", input.merchant_id))) throw notFound("Merchant");
  const deal_id = randomId("DEAL"), now = new Date().toISOString();
  await r.create("Deals", [{ deal_id, ...input, status: "new", created_at: now, updated_at: now }]);
  await audit(r, actorOf(req), [{ merchant_id: input.merchant_id, entity_type: "deal", entity_id: deal_id, action: "created" }]);
  return { deal_id };
});
