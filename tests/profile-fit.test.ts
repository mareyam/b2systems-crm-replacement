import { describe, expect, it } from "vitest";
import { fit, hasProfile, type Profile } from "@/lib/funders/profile";
import type { Lender } from "@/types";

const blank: Profile = { credit: "", tib: "", revenue: "", nsf: "", positions: "", adb: "", state: "" };
const lender = { min_credit_score: "600", min_time_in_business_months: "24", min_monthly_revenue: "30000", max_nsf_per_month: "5", max_existing_positions: "3", min_avg_daily_balance: "3000" } as Lender;
describe("merchant profile fit", () => {
  it("checks only the boxes that are filled in", () => { expect(hasProfile(blank)).toBe(false); expect(fit(blank, lender).ok).toBe(true); });
  it("passes a merchant that meets every limit", () => expect(fit({ ...blank, credit: "650", tib: "3", revenue: "40,000", nsf: "2", positions: "1", adb: "5000" }, lender).ok).toBe(true));
  it("says why a merchant fails", () => { const r = fit({ ...blank, credit: "550", tib: "1" }, lender); expect(r.ok).toBe(false); expect(r.why).toHaveLength(2); });
  it("checks state and credit on a B2 funder", () => {
    const b2 = { credit_score: "650", states_any: "Texas, Florida", states_none: "" };
    expect(fit({ ...blank, credit: "700", state: "Texas" }, undefined, b2).ok).toBe(true);
    expect(fit({ ...blank, credit: "600", state: "Ohio" }, undefined, b2).why).toHaveLength(2);
  });
});
