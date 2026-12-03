import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { randomId } from "@/lib/ids";
import { notFound } from "@/lib/server/errors";

const t = (n = 200) => z.string().trim().max(n).default("");
const applicant = z.object({ applicant_id: z.string().optional(), first_name: t(80).pipe(z.string().min(1, "First name is required")), last_name: t(80).pipe(z.string().min(1, "Last name is required")), email: t(), phone: t(40), role: t(60), date_of_birth: t(20),
  ownership_pct: t(8), credit_score: t(4), tax_id_last4: t(4), street_address: t(), city: t(100), state: t(2), zip: t(12), country: t(60) });

/** PATCH { applicants }: saves every applicant of a merchant. Rows with an applicant_id are updated, rows without one are added. */
export const PATCH = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const r = repo(); await requireSchema(r);
  const { id } = await ctx.params, merchant = await r.get("Merchants", id); if (!merchant) throw notFound("Merchant");
  const { applicants } = await body(req, z.object({ applicants: z.array(applicant).min(1).max(10) }));
  const now = new Date().toISOString(), old = await r.find("Applicants", { merchant_id: id });
  const updates = applicants.filter((a) => a.applicant_id && old.some((o) => o.applicant_id === a.applicant_id)).map(({ applicant_id, ...set }) => ({ id: applicant_id!, set }));
  const fresh = applicants.filter((a) => !a.applicant_id || !old.some((o) => o.applicant_id === a.applicant_id)).map(({ applicant_id: _x, ...a }) => ({ applicant_id: randomId("APP"), merchant_id: id, ...a, created_at: now }));
  if (updates.length) await r.update("Applicants", updates);
  if (fresh.length) await r.create("Applicants", fresh);
  const a1 = applicants[0], owner = `${a1.first_name} ${a1.last_name}`;
  if (merchant.owner !== owner || (a1.credit_score && merchant.credit_score !== a1.credit_score)) await r.update("Merchants", [{ id, set: { owner, ...(a1.credit_score ? { credit_score: a1.credit_score } : {}), updated_at: now } }]);
  await audit(r, actorOf(req), [{ merchant_id: id, entity_type: "merchant", entity_id: id, action: "applicants updated", new_value: `${applicants.length} applicant(s)` }]);
  return { ok: true };
});
