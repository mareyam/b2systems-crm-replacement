import { after } from "next/server";
import { syncPipeline } from "@/lib/server/pipeline";
import { syncDealSubmissions } from "@/lib/server/ghl-submission";
import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { AppError, notFound } from "@/lib/server/errors";
import { moveCard, STAGES, type Stage } from "@/lib/server/board";

export const POST = handle(async (req) => {
  const { submissionId, stage } = (await req.json().catch(() => ({}))) as { submissionId?: string; stage?: Stage };
  if (!submissionId || !stage || !STAGES.includes(stage)) throw new AppError("Unknown card or column");
  const r = repo(); await requireSchema(r);
  // a card made from clicked steps is named after its deal; it can only be moved when the deal has one funder
  const own = submissionId.startsWith("deal-") ? await r.find("Lender_Submissions", { deal_id: submissionId.slice(5) }) : [];
  const sub = submissionId.startsWith("deal-") ? (own.length === 1 ? own[0] : undefined) : await r.get("Lender_Submissions", submissionId);
  if (!sub) throw notFound("Funder submission");
  await moveCard(r, sub, stage, actorOf(req));
  after(async () => { await syncDealSubmissions(r, sub.deal_id); await syncPipeline(r, sub.deal_id); }); // GoHighLevel is updated after the answer, so the card does not wait
  return { stage };
});
