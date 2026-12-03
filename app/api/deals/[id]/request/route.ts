import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { formatAmount } from "@/lib/outreach/template";
import { notFound } from "@/lib/server/errors";

/** PATCH { requested_amount, use_of_funds }: what the merchant wants to borrow and why. It fills the lender emails. */
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const i = await body(req, z.object({ requested_amount: z.string().trim().max(60).default(""), use_of_funds: z.string().trim().max(300).default("") }));
  const r = repo(); await requireSchema(r);
  const id = (await ctx.params).id, deal = await r.get("Deals", id); if (!deal) throw notFound("Deal");
  const amount = i.requested_amount ? formatAmount(i.requested_amount) : "";
  await r.update("Deals", [{ id, set: { requested_amount: amount, use_of_funds: i.use_of_funds, updated_at: new Date().toISOString() } }]);
  await audit(r, actorOf(req), [{ merchant_id: deal.merchant_id, entity_type: "deal", entity_id: id, action: "funding request changed", old_value: `${deal.requested_amount ?? ""} | ${deal.use_of_funds ?? ""}`, new_value: `${amount} | ${i.use_of_funds}` }]);
  return { requested_amount: amount, use_of_funds: i.use_of_funds };
});
