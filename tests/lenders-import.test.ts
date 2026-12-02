import { describe, expect, it } from "vitest";
import { parseCriteria } from "@/lib/lenders/import-criteria";

const grid = [
  [null, "Alpha Funding (1)", "Beta Capital (2)"],
  ["CONTACT", "x", "y"],
  ["MONTHLY GROSS REVENUE ($)", 15000, "N/A"],
  ["TIME IN BUSINESS", 2, 0.5],
  ["CREDIT SCORE MINIMUM", 600, 550],
  ["NSF MAXIMUM", 4, 6],
  ["POSITIONS (MINIMUM)", 1, 0],
  ["POSITIONS (MAXIMUM)", 2, 3],
  ["DAILY BALANCE", 1000, 500],
  ["RESTRICTED INDUSTRY", "Cannabis; Firearms", null],
];
describe("lender criteria import", () => {
  it("maps rows by label to structured columns and keeps the rest as notes", () => {
    const { lenders } = parseCriteria(grid, [["List of lenders that dont fund Trucking"], ["ALPHA FUNDING"], ["BETA CAPITAL {$50K}"]]);
    expect(lenders).toHaveLength(2);
    expect(lenders[0]).toMatchObject({ lender_name: "Alpha Funding", min_monthly_revenue: "15000", min_time_in_business_months: "24", min_credit_score: "600", max_nsf_per_month: "4", max_existing_positions: "2", min_avg_daily_balance: "1000", restricted_industries: "trucking" });
    expect(lenders[0].source_note).toContain("Cannabis; Firearms");
    expect(lenders[0].source_note).toContain("Minimum existing positions: 1");
    expect(lenders[1]).toMatchObject({ min_monthly_revenue: "", min_time_in_business_months: "6", restricted_industries: "" });
    expect(lenders[1].source_note).toContain("Trucking: listed with conditions");
  });
  it("warns instead of guessing when a criterion row is missing", () => {
    const { warnings, lenders } = parseCriteria([[null, "Gamma"], ["CREDIT SCORE MINIMUM", 700]]);
    expect(lenders[0].min_credit_score).toBe("700");
    expect(warnings.join(" ")).toContain("revenue");
  });
});
