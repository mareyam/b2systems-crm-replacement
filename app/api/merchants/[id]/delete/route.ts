import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { deleteMerchant } from "@/lib/server/delete-merchant";

export const maxDuration = 300;
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const { name } = (await req.json().catch(() => ({}))) as { name?: string };
  const r = repo(); await requireSchema(r);
  return deleteMerchant(r, id, name ?? "", actorOf(req));
});
