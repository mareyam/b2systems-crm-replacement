import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { mergeDeals } from "@/lib/server/mutations";
/** POST { targetDealId }: move this deal's statements into the target deal. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { targetDealId } = await body(req, z.object({ targetDealId: z.string().min(1) }));
  return mergeDeals(repo(), (await ctx.params).id, targetDealId, actorOf(req));
});
