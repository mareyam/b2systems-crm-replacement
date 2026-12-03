import type { DataStore } from "@/lib/data/store";
import { toMerchant } from "@/lib/google-sheets/records";
import { contactFor, FIELDS } from "@/lib/ghl/fields";
import type { Ghl } from "./ghl";

/**
 * Creates or updates the ONE GoHighLevel contact for a merchant. The owner (the applicant) is the person; the business details,
 * lender requirements and tax/credit details go in the custom fields. The contact id is saved on the merchant, so the next
 * call updates the same contact instead of making a new one. GoHighLevel can only match a new contact on email or phone.
 */
export async function syncMerchantContact(repo: DataStore, ghl: Ghl, merchantId: string, extra: Record<string, string> = {}): Promise<{ id: string; created: boolean } | { skipped: string }> {
  const row = await repo.get("Merchants", merchantId); if (!row) return { skipped: "merchant not found" };
  const m = toMerchant(row), owner = (await repo.find("Applicants", { merchant_id: merchantId }))[0];
  const { standard, custom: base } = contactFor(m, owner), custom = { ...base, ...extra };
  const known = m.ghl_contact_id ?? "";
  if (!known && !standard.email && !standard.phone) return { skipped: "the owner has no personal email or phone, so GoHighLevel cannot match or create the contact" };
  const ids = await ghl.customFieldIds();
  const customFields = FIELDS.filter((f) => ids[f.name] && custom[f.key]).map((f) => ({ id: ids[f.name], field_value: custom[f.key] }));
  const { id } = await ghl.upsertMerchantContact({ id: known, standard, customFields, tags: ["Merchant"] });
  if (id !== known) await repo.update("Merchants", [{ id: merchantId, set: { ghl_contact_id: id } }]);
  return { id, created: !known };
}
