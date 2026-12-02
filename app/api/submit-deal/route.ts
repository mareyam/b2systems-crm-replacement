import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { randomId } from "@/lib/ids";
import { notFound } from "@/lib/server/errors";

const PROVISIONAL = "NEW SUBMISSION";
const history = (r: ReturnType<typeof repo>, deal_id: string, merchant_id: string, from: string, to: string, by: string, note: string) =>
  r.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id, merchant_id, old_status: from, new_status: to, changed_by: by, changed_at: new Date().toISOString(), note }]).catch(() => undefined);

/** Step 1: create a provisional merchant and a deal in Processing. The merchant is named from the statements in step 3. */
export const POST = handle(async (req) => {
  const r = repo(); await requireSchema(r);
  const actor = actorOf(req), now = new Date().toISOString();
  const merchant_id = randomId("MER"), deal_id = randomId("DEAL");
  await r.create("Merchants", [{ merchant_id, legal_name: `${PROVISIONAL} ${deal_id.slice(-6)}`, created_at: now, updated_at: now }]);
  await r.create("Deals", [{ deal_id, merchant_id, source_ref: "Submit deal (file upload)", status: "processing", created_at: now, updated_at: now }]);
  await history(r, deal_id, merchant_id, "", "processing", actor, "Submitted by file upload");
  await audit(r, actor, [{ merchant_id, entity_type: "deal", entity_id: deal_id, action: "created", new_value: "Submit deal (file upload)" }]);
  return { deal_id, merchant_id };
});

/** Step 3: name the merchant from the account holder on the statements and move the deal to ISO review if anything needs a person. */
export const PATCH = handle(async (req) => {
  const r = repo(); await requireSchema(r);
  const { dealId } = await body(req, z.object({ dealId: z.string().min(1) }));
  const deal = await r.get("Deals", dealId); if (!deal) throw notFound("Deal");
  const actor = actorOf(req), merchant = await r.get("Merchants", deal.merchant_id); if (!merchant) throw notFound("Merchant");
  const statements = await r.find("Statements", { deal_id: dealId });
  const accounts = await r.find("Accounts", { merchant_id: deal.merchant_id });
  let name = merchant.legal_name, renamed = false, note = "";
  const holder = accounts.map((a) => (a.account_holder ?? "").trim()).find(Boolean) ?? "";
  if (merchant.legal_name.toUpperCase().startsWith(PROVISIONAL) && holder) {
    const clash = (await r.list("Merchants")).some((m) => m.merchant_id !== merchant.merchant_id && m.legal_name.trim().toUpperCase() === holder.toUpperCase());
    if (clash) note = `A merchant named "${holder}" already exists, so this deal kept its temporary name. Merge it manually.`;
    else { await r.update("Merchants", [{ id: merchant.merchant_id, set: { legal_name: holder, updated_at: new Date().toISOString() } }]); name = holder; renamed = true; }
  }
  // a submitted deal stays in Processing; statements that need a person are flagged inside that step
  const needsReview = !statements.length;
  const status = needsReview ? "iso review" : "processing";
  if (status !== deal.status) {
    await r.update("Deals", [{ id: dealId, set: { status, updated_at: new Date().toISOString() } }]);
    await history(r, dealId, deal.merchant_id, deal.status, status, actor, needsReview ? "Moved automatically: no statement could be read" : "");
  }
  await audit(r, actor, [{ merchant_id: deal.merchant_id, entity_type: "deal", entity_id: dealId, action: "submitted", new_value: `${statements.length} statement(s), status ${status}${renamed ? `, merchant ${name}` : ""}` }]);
  return { merchantName: name, renamed, status, statements: statements.length, note };
});
