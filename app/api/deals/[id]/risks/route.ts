import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { reviewRisk } from "@/lib/server/mutations";
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const i = await body(req, z.object({ flagId: z.string(), status: z.enum(["open", "acknowledged", "dismissed"]) }));
  await reviewRisk(repo(), (await ctx.params).id, i.flagId, i.status, actorOf(req));
});
