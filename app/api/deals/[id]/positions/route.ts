import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { reviewPosition } from "@/lib/server/mutations";
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const i = await body(req, z.object({ positionId: z.string(), status: z.enum(["unverified", "suspected", "confirmed", "rejected"]) }));
  await reviewPosition(repo(), (await ctx.params).id, i.positionId, i.status, actorOf(req));
});
