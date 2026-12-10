import { after } from "next/server";
import { syncPipeline } from "@/lib/server/pipeline";
import { syncDealSubmissions } from "@/lib/server/ghl-submission";
import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { AppError, notFound } from "@/lib/server/errors";
import { randomId } from "@/lib/ids";
import { KINDS, OFFER_FIELDS } from "@/lib/submissions/model";

/** Adds one history entry by hand, or confirms or rejects one read from an email. Old entries are never changed otherwise. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params, body = (await req.json().catch(() => ({}))) as Record<string, string>;
  const r = repo(); await requireSchema(r);
  const sub = await r.get("Lender_Submissions", id); if (!sub) throw notFound("Funder submission");
  const actor = actorOf(req), now = new Date().toISOString();
  if (body.event_id) {
    const event = await r.get("Submission_Events", body.event_id);
    if (!event || event.submission_id !== id || !["confirmed", "rejected"].includes(body.review)) throw new AppError("Unknown update");
    await r.update("Submission_Events", [{ id: body.event_id, set: { review_status: body.review } }]);
  } else {
    if (!Object.hasOwn(KINDS, body.kind) || body.kind === "none") throw new AppError("Choose what happened");
    const values = Object.fromEntries([...OFFER_FIELDS, "loan_lender", "balance"].map((k) => [k, String(body[k] ?? "").trim().slice(0, 200)]).filter(([, v]) => v));
    const note = String(body.note ?? "").trim().slice(0, 2000), next = String(body.next_action ?? "").trim().slice(0, 500);
    if (["note", "balance"].includes(body.kind) && !note && !next && !Object.keys(values).length) throw new AppError("Write the update first");
    await r.create("Submission_Events", [{ event_id: randomId("EVT"), submission_id: id, deal_id: sub.deal_id, merchant_id: sub.merchant_id, event_date: now, kind: body.kind, note, next_action: next, data_json: JSON.stringify(values), email_id: "", source: "manual", review_status: "confirmed", actor, created_at: now }]);
  }
  await audit(r, actor, [{ merchant_id: sub.merchant_id, entity_type: "submission", entity_id: id, action: body.event_id ? body.review : "update added", new_value: body.event_id || body.kind }]);
  after(async () => { await syncDealSubmissions(r, sub.deal_id); await syncPipeline(r, sub.deal_id); });
  return { ok: true };
});
