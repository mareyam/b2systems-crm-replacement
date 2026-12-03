import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { syncMerchantContact } from "@/lib/server/ghl-contact";
import { contactFor, FIELDS, FOLDERS } from "@/lib/ghl/fields";
import type { Ghl } from "@/lib/server/ghl";
import type { Merchant } from "@/types";

const ids = Object.fromEntries(FIELDS.map((f, i) => [f.name, `F${i}`]));
const setup = async (owner: Record<string, string> | null) => {
  const repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema();
  await repo.create("Merchants", [{ merchant_id: "M1", legal_name: "ACME LLC", trade_name: "Acme", industry: "Retail", state: "TX", monthly_revenue: "30000", tib_years: "", time_in_business_months: "48", credit_score: "600", nsf_max: "5", positions_min: "0", positions_max: "3", daily_balance: "3000", created_at: "", updated_at: "" }]);
  if (owner) await repo.create("Applicants", [{ applicant_id: "A1", merchant_id: "M1", first_name: "Sam", last_name: "Lee", email: "sam@acme.com", phone: "+15551234567", role: "Owner", ownership_pct: "100", date_of_birth: "1980-02-03", credit_score: "710", city: "Austin", state: "TX", zip: "78701", country: "United States", street_address: "1 Main", ...owner }]);
  const calls: { id: string; standard: Record<string, string>; customFields: { id: string; field_value: string }[] }[] = [];
  const ghl = { customFieldIds: async () => ids, upsertMerchantContact: async (i: (typeof calls)[number]) => { calls.push(i); return { id: i.id || "C1" }; } } as unknown as Ghl;
  return { repo, ghl, calls };
};
describe("merchant contact in GoHighLevel", () => {
  it("has five ordered folders and unique field names, with the exact lender names", () => {
    expect(FOLDERS).toHaveLength(5); expect(new Set(FIELDS.map((f) => f.name)).size).toBe(FIELDS.length);
    expect(FIELDS.filter((f) => f.folder === 2).every((f) => f.name.startsWith("Lender ") && f.name.endsWith("Required") || f.name === "Lender Time in Business Required (Years)")).toBe(true);
  });
  it("makes one contact from the owner, then updates it", async () => {
    const { repo, ghl, calls } = await setup({});
    expect(await syncMerchantContact(repo, ghl, "M1")).toEqual({ id: "C1", created: true });
    expect(calls[0].standard).toMatchObject({ firstName: "Sam", lastName: "Lee", email: "sam@acme.com", dateOfBirth: "1980-02-03", city: "Austin", country: "US", companyName: "ACME LLC" });
    const val = (name: string) => calls[0].customFields.find((c) => c.id === ids[name])?.field_value;
    expect(val("Lender Time in Business Required (Years)")).toBe("4"); expect(val("Lender Credit Score Minimum Required")).toBe("600"); expect(val("Personal Credit Score")).toBe("710"); expect(val("Owner Role")).toBe("Owner");
    expect((await repo.get("Merchants", "M1"))?.ghl_contact_id).toBe("C1");
    expect(await syncMerchantContact(repo, ghl, "M1")).toEqual({ id: "C1", created: false }); expect(calls[1].id).toBe("C1");
  });
  it("skips when GoHighLevel could not match the person", async () => {
    const { repo, ghl, calls } = await setup({ email: "", phone: "" });
    expect(await syncMerchantContact(repo, ghl, "M1")).toHaveProperty("skipped"); expect(calls).toHaveLength(0);
  });
  it("builds a contact from a merchant with no owner without crashing", () => { expect(contactFor({ merchant_id: "M", legal_name: "X" } as Merchant, undefined).standard.firstName).toBe(""); });
});
