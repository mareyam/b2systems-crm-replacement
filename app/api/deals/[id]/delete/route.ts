import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { deleteDeal } from "@/lib/server/delete-merchant";

export const maxDuration = 300;
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const r = repo(); await requireSchema(r);
  return deleteDeal(r, id, actorOf(req));
});
