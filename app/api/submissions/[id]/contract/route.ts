import { handle, actorOf } from "@/lib/server/api";
import { ghlClient } from "@/lib/server/ghl";
import { repo } from "@/lib/server/context";
import { sendSubmissionContract } from "@/lib/server/contracts";

/** POST: sends the funding agreement for this lender submission (merchant signs first, then the lender). */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => sendSubmissionContract(repo(), ghlClient(), (await ctx.params).id, actorOf(req)));
