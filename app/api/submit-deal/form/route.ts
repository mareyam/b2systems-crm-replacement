import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { randomId } from "@/lib/ids";

const t = (n = 200) => z.string().trim().max(n).default("");
const applicant = z.object({ first_name: t(80).pipe(z.string().min(1)), last_name: t(80).pipe(z.string().min(1)), email: t(200), phone: t(40), role: t(60), date_of_birth: t(20), ownership_pct: t(8), credit_score: t(4),
  tax_id_last4: t(4), street_address: t(200), city: t(100), state: t(2), zip: t(12), country: t(60) });
const schema = z.object({
  legal_name: t().pipe(z.string().min(1)), trade_name: t(), entity_type: t(), incorporation_date: t(20), industry: t(), tax_id_last4: t(4), phone: t(40), email: z.union([z.literal(""), z.email()]).default(""),
  website: t(300), street: t(200), city: t(100), state: t(2), zip: t(12), country: t(60), home_based: t(5), applicants: z.array(applicant).min(1).max(10),
});

/** Creates a merchant, its applicants and a deal in Processing from the Submit deal form. Statements are uploaded afterwards. */
export const POST = handle(async (req) => {
  const r = repo(); await requireSchema(r);
  const i = await body(req, schema), actor = actorOf(req);
  // a merchant that is already here gets a new deal added to it; nothing it already has is overwritten
  const existing = (await r.list("Merchants")).find((m) => m.legal_name.trim().toUpperCase() === i.legal_name.toUpperCase());
  const now = new Date().toISOString(), merchant_id = existing?.merchant_id ?? randomId("MER"), deal_id = randomId("DEAL"), a1 = i.applicants[0];
  const months = i.incorporation_date && Number.isFinite(Date.parse(i.incorporation_date)) ? String(Math.max(0, Math.floor((Date.now() - Date.parse(i.incorporation_date)) / (30.4375 * 864e5)))) : "";
  const fresh = {
    merchant_id, legal_name: i.legal_name, owner: `${a1.first_name} ${a1.last_name}`, address: [i.street, i.city, [i.state, i.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "), industry: i.industry, state: i.state,
    created_at: now, updated_at: now, email: i.email, phone: i.phone, time_in_business_months: months, credit_score: a1.credit_score, trade_name: i.trade_name, entity_type: i.entity_type,
    incorporation_date: i.incorporation_date, website: i.website, city: i.city, zip: i.zip, country: i.country, home_based: i.home_based, tax_id_last4: i.tax_id_last4,
  };
  if (!existing) await r.create("Merchants", [fresh]);
  else {
    const blank = Object.entries(fresh).filter(([k, v]) => v && !["merchant_id", "legal_name", "created_at", "updated_at"].includes(k) && !String(existing[k] ?? "").trim());
    if (blank.length) await r.update("Merchants", [{ id: merchant_id, set: { ...Object.fromEntries(blank), updated_at: now } }]);
  }
  const known = existing ? (await r.find("Applicants", { merchant_id })).map((a) => `${a.first_name} ${a.last_name}`.trim().toLowerCase()) : [];
  const newPeople = i.applicants.filter((a) => !known.includes(`${a.first_name} ${a.last_name}`.trim().toLowerCase()));
  if (newPeople.length) await r.create("Applicants", newPeople.map((a) => ({ applicant_id: randomId("APP"), merchant_id, ...a, created_at: now })));
  await r.create("Deals", [{ deal_id, merchant_id, source_ref: "Submit deal (form)", status: "processing", created_at: now, updated_at: now }]);
  await r.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id, merchant_id, old_status: "", new_status: "processing", changed_by: actor, changed_at: now, note: "Submitted by form" }]).catch(() => undefined);
  await audit(r, actor, [{ merchant_id, entity_type: "merchant", entity_id: merchant_id, action: existing ? "deal added" : "created", new_value: i.legal_name }, { merchant_id, entity_type: "deal", entity_id: deal_id, action: "created", new_value: "Submit deal (form)" }]);
  return { deal_id, merchant_id };
});
