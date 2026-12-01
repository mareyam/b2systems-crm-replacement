import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { merchantFields } from "@/lib/server/validation";
import { randomId } from "@/lib/ids";
import { AppError } from "@/lib/server/errors";
export const GET = handle(async () => ({ merchants: await repo().list("Merchants") }));
export const POST = handle(async (req) => {
  await requireSchema(repo());
  const input = await body(req, z.object(merchantFields));
  const r = repo(), name = input.legal_name.toUpperCase();
  if ((await r.list("Merchants")).some((m) => m.legal_name.trim().toUpperCase() === name)) throw new AppError("A merchant with that legal name already exists", 409);
  const merchant_id = randomId("MER"), now = new Date().toISOString();
  await r.create("Merchants", [{ ...input, merchant_id, created_at: now, updated_at: now }]);
  await audit(r, actorOf(req), [{ merchant_id, entity_type: "merchant", entity_id: merchant_id, action: "created", new_value: input.legal_name }]);
  return { merchant_id };
});
