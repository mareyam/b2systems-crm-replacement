import { handle } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { loadDeal } from "@/lib/server/deals";
import { buildTxRows } from "@/lib/server/tx-rows";
/** GET ?offset=0&limit=50&q=&ty=&stmt= : the next slice of a deal's transactions, newest first. */
export const GET = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const u = new URL(req.url), n = (k: string, def: number) => Math.max(0, Math.min(200, Number(u.searchParams.get(k)) || def));
  const d = await loadDeal(repo(), (await ctx.params).id);
  return buildTxRows(d, { stmt: u.searchParams.get("stmt") ?? undefined, q: u.searchParams.get("q") ?? "", ty: u.searchParams.get("ty") ?? "", offset: Number(u.searchParams.get("offset")) || 0, limit: n("limit", 50) || 50 });
});
