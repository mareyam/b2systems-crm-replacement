import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { saveAnalysis } from "@/lib/server/deals";
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => saveAnalysis(repo(), (await ctx.params).id, actorOf(req)));
