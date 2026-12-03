import { describe, expect, it } from "vitest";
import { matchFunder, unavailableReason, type FunderRow } from "@/lib/funders/match";
import type { Merchant } from "@/types";
import { cleanName, nameKey } from "@/lib/funders/names";

const f = (o: Partial<FunderRow> = {}): FunderRow => ({ funder_id: "F1", name: "Test Funder", active: "yes", vetted: "Vetted", tier: "Tier A", funding_range: "$10k – $500k", term_range: "3 – 12 months", country: "United States", states_any: "Alabama, Illinois, New York", states_none: "", restricted_industries: "Cannabis, Transportation (Trucking), Agriculture, Forestry, Fishing and Hunting", entity_rule: "Is none of", entity_types: "Sole Proprietorship", credit_score: "600", ...o });
const m = (o: Partial<Merchant> = {}): Merchant => ({ merchant_id: "M", legal_name: "X", owner: "", address: "", industry: "Restaurants and Food Services", state: "IL", created_at: "", email: "", phone: "", time_in_business_months: "", credit_score: "650", updated_at: "", entity_type: "Limited Liability Company", ...o });

describe("B2 funder matching", () => {
  it("is eligible when every listed criterion is met, and notes the unchecked amount and term", () => {
    const r = matchFunder(f(), m());
    expect(r.status).toBe("Eligible");
    expect(r.notes.join(" ")).toContain("no amount is requested");
  });
  it("fails on credit score, state, restricted industry and entity type", () => {
    expect(matchFunder(f(), m({ credit_score: "550" })).status).toBe("Ineligible");
    expect(matchFunder(f(), m({ state: "TX" })).notMet.join(" ")).toContain("Does not serve Texas");
    expect(matchFunder(f(), m({ industry: "Cannabis" })).status).toBe("Ineligible");
    expect(matchFunder(f(), m({ industry: "Agriculture, Forestry, Fishing and Hunting" })).status).toBe("Ineligible");
    expect(matchFunder(f(), m({ entity_type: "Sole Proprietorship" })).status).toBe("Ineligible");
  });
  it("asks for review instead of guessing when merchant details are missing", () => {
    const r = matchFunder(f(), m({ credit_score: "", industry: "", entity_type: "" }));
    expect(r.status).toBe("Needs review");
    expect(r.missing.join(" ")).toMatch(/Credit score.*Industry.*Type of entity/);
  });
  it("accepts a full state name and infers the United States from a US state", () => {
    expect(matchFunder(f(), m({ state: "Illinois" })).status).toBe("Eligible");
    expect(matchFunder(f(), m({ state: "" })).missing).toContain("State");
  });
  it("flags workbook lenders that are not accepting deals", () => {
    expect(unavailableReason("FundKite (1) (INACTIVE)")).toBe("INACTIVE");
    expect(unavailableReason("Liberty (1) (DON'T SEND)")).toMatch(/DON.T SEND/);
    expect(unavailableReason("Spartan Capital (Expired Agreement)")).toContain("Expired");
    expect(unavailableReason("Lending Valley (PAUSE SUBS)")).toContain("PAUSE");
    expect(unavailableReason("Fintegra (60-Day On Hold)")).toContain("On Hold");
    expect(unavailableReason("Kapitus (1)")).toBe("");
  });

  it("recognises the same company across the two lists", () => {
    expect(nameKey("IOU Financial")).toBe(nameKey("IOU"));
    expect(nameKey("Kapitus")).toBe(nameKey("Kapitus (1)"));
    expect(nameKey("FundKite")).toBe(nameKey("FundKite (1) (INACTIVE)"));
    expect(nameKey("Kapitus")).not.toBe(nameKey("Kalamata"));
    expect(cleanName("Fintegra (60-Day On Hold)")).toBe("Fintegra");
  });
});
