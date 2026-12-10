import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { ghlClient, ghlConfig } from "@/lib/server/ghl";
import { files } from "@/lib/server/context";
import { sendOutreach } from "@/lib/server/outreach";
import { syncDealSubmissions } from "@/lib/server/ghl-submission";

export const maxDuration = 60;
/** POST: send a lender the request email the person just reviewed. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const i = await body(req, z.object({ lenderKey: z.string().min(1).max(200), lenderName: z.string().min(1).max(200), group: z.enum(["b2", "alex"]), to: z.string().max(200), subject: z.string().max(300), body: z.string().max(20000), resend: z.boolean().optional() }));
  const dealId = (await ctx.params).id;
  const sent = await sendOutreach(repo(), ghlClient(), ghlConfig().from, { ...i, dealId, actor: actorOf(req) }, files());
  await syncDealSubmissions(repo(), dealId, i.lenderKey);
  return sent;
});
