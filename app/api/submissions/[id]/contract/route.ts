import { handle, actorOf } from "@/lib/server/api";
import { ghlClient } from "@/lib/server/ghl";
import { repo } from "@/lib/server/context";
import { sendSubmissionContract } from "@/lib/server/contracts";

/** POST: sends the contract of this lender submission to the funder. The merchant's follows by itself once the funder has signed. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => sendSubmissionContract(repo(), ghlClient(), (await ctx.params).id, "funder", actorOf(req)));
