import { describe, expect, it } from "vitest";
import { commissionOf, consolidated, money, offerState, parseWorkbook } from "@/lib/stats/parse";
import { filterRange, totals } from "@/lib/stats/metrics";

const month = { title: "November 2026", rows: [
  ["", "", "", "Month to Date:", "Total Funded: $10,000"],
  ["DATE", "DEAL:", "", "APPROVED", "DECLINED", "STATUS"],
  ["11-13-26", "ACME LLC", "Kick", "$10,000 1.49", "", "11-13 FUNDED $10K 12 Points", "", "Amount Needed: $20,000\nTotal of deposits: $50,000\nTotal of deposits: $30,000"],
  ["Pat", "Sam Lee", "Bitty", "$15,000"], ["", "sam@acme.com", "CFG", "", "FICO too low"], ["", "(609) 555-1000"],
  ["11-14-26", "NOPE INC", "CFG", "", "", "DECLINED 11-14 - low revenue"], ["", "Jo Doe"], ["", "jo@nope.com"],
] };
const ledger = { title: "ALL FUNDED DEALS 2026", rows: [
  ["Business / DBA", "Owner", "Lender", "Funded date", "Funded amount", "Follow-up / notes"],
  ["ACME LLC", "Sam Lee", "KICK ADVANCE", "2026-11-13", "$10,000.00", ""],
  ["ACME LLC", "Sam Lee", "Kick", "2026-11-13", "$10,000.00", ""], // the same funding twice
  ["TOTAL COMFORT LLC", "", "CFG", "2026-10-02", "$30,000.00", ""], // a business whose name has "total" in it
  ["NO AMOUNT LLC", "", "CFG", "2026-11-01", "", ""],
  ["", "", "", "", "$2,046,000.00", ""], // a total row
] };

describe("reading the submissions spreadsheet", () => {
  const d = parseWorkbook([month, ledger]);
  it("groups rows into one deal per merchant and keeps requested, approved and funded apart", () => {
    expect(d.deals.map((x) => [x.business.v, x.status])).toEqual([["ACME LLC", "Funded"], ["NOPE INC", "Declined"]]);
    expect(d.deals[0]).toMatchObject({ requested: 20000, approved: 15000, monthlyRevenue: 40000, email: { v: "sam@acme.com", row: 4, col: 1 } });
  });
  it("counts a funding once, ignores total rows and reports a missing amount", () => {
    expect(totals(d.deals.map((x) => ({ ...x, business: x.business.v, offers: [] })), d.funded)).toMatchObject({ fundedAmount: 40000, fundedCount: 2, commissions: 1200, declined: 1 });
    expect(d.issues.duplicateFunded).toHaveLength(1); expect(d.issues.fundedWithoutAmount).toHaveLength(1);
    expect(d.headline["2026-11"]).toBe(10000);
  });
  it("does not split a block at a partner's email, and drops a rescinded offer", () => {
    const m = parseWorkbook([{ title: "May 2026", rows: [["DATE", "DEAL:"], ["05-01-26", "BETA LLC", "CFG", "OFFER RESCINDED — $25,000 withdrawn"], ["", "Al Ray"], ["", "al@beta.com"], ["", "BUSINESS PARTNER'S INFO"], ["", "Bo Ray", "Kick"], ["", "bo@beta.com"]] }]);
    expect(m.deals.map((x) => [x.business.v, x.status, x.approved])).toEqual([["BETA LLC", "Declined", null]]);
  });
  it("never guesses money", () => {
    expect(money("12 points")).toBeNull(); expect(money("10k")).toBe(10000);
    expect(commissionOf("renewed", 5000)).toBeNull(); expect(commissionOf("Origination commission $2,820", 23500)).toBe(2820);
    expect(offerState("submitted", "", "DECLINED --- default history")).toBe("Declined");
  });
});

describe("stats rules", () => {
  it("counts a consolidation at half", () => { expect(consolidated(40000, "FUNDED $40K Consolidation").counted).toBe(20000); expect(consolidated(40000, "FUNDED $40K").counted).toBe(40000); });
  it("counts a merchant once across months, at the furthest status", () => {
    const deal = (month: string, status: "Declined" | "Funded", approved: number | null) => ({ month, date: "", business: "ACME LLC", status, approved, requested: 5000, offers: [] });
    expect(totals([deal("2026-01", "Declined", null), deal("2026-02", "Funded", 9000)], [])).toMatchObject({ submissions: 1, declined: 0, fundedDeals: 1, approvedAmount: 9000, requestedAmount: 5000 });
  });
  it("keeps a record with no day date when its month is in the range", () => {
    const rows = [{ month: "2026-03", date: "" }, { month: "2026-03", date: "2026-03-20" }, { month: "2026-04", date: "" }];
    expect(filterRange(rows, "2026-03-01", "2026-03-10")).toEqual([rows[0]]);
    expect(filterRange(rows, "", "")).toHaveLength(3);
  });
});
