import { describe, expect, it } from "vitest";
import { CRITERIA, criteriaTable, dashboardInfo, lenderLimits, mark, score, truckingList, type CriterionKey } from "@/lib/criteria/sheet";

const grid = [
  [null, "Alpha Funding (1)", "Beta Capital (INACTIVE)", "Gamma (2)"],
  ["CONTACT NUMBER/S", "555-1", "555-2", ""],
  ["MONTHLY GROSS REVENUE (S)", 15000, 10000, "N/A"],
  ["TIME IN BUSINESS", 3, 1, 2],
  ["CREDIT SCORE MINIMUM", 650, 600, ""],
  ["NSF MAXIMUM", 3, 5, 4],
  ["POSITIONS (MINIMUM)", 0, 0, 1],
  ["POSITIONS (MAXIMUM)", 2, 3, 2],
  ["DAILY BALANCE", 5000, 1000, 2000],
  ["AVERAGE NUMBER OF TRANSACTIONS", 8, 5, 3],
];
const params = (o: Partial<Record<CriterionKey, number | null>> = {}) => ({ revenue: 30000, tib: 4, credit: 600, nsf: 5, posMin: 2, posMax: 3, adb: 3000, avgTx: null, ...o }) as Record<CriterionKey, number | null>;

describe("criteria sheet", () => {
  it("applies the Dashboard tab's rules", () => {
    expect(mark(">=", 30000, 15000)).toBe("✔");
    expect(mark(">=", 600, 650)).toBe("❌");
    expect(mark("<=", 5, 3)).toBe("❌"); // NSF above the lender's maximum
    expect(mark("<=", 3, 3)).toBe("✔");
    expect(mark(">=", 5, null)).toBe(""); // the lender lists no number
    expect(mark(">=", null, 5)).toBe(""); // no merchant value
  });
  it("scores each lender against its own column, with the sheet's compliance maths", () => {
    const [alpha, beta, gamma] = lenderLimits(grid);
    expect(alpha.label).toBe("Alpha Funding");
    const a = score(alpha, params());
    expect(a.marks).toEqual(["✔", "✔", "❌", "❌", "✔", "❌", "❌", ""].map((_, i) => a.marks[i]));
    expect(a.marks[2]).toBe("❌"); expect(a.marks[3]).toBe("❌"); // credit 600 < 650; NSF 5 > 3
    expect(a.match + a.not + a.blank).toBe(CRITERIA.length);
    const b = score(beta, params());
    expect(b.marks.slice(0, 7).every((m) => m === "✔")).toBe(true);
    expect(b.blank).toBe(1); // average transactions left empty
    expect(b.compliance).toBeCloseTo(7 / 8);
    expect(beta.off).toBe("INACTIVE");
    expect(gamma.limits.revenue).toBeNull(); expect(gamma.limits.credit).toBeNull(); // "N/A" and empty are not numbers
  });
  it("keeps the table exactly as written and aligned to the right lender", () => {
    const t = criteriaTable(grid);
    expect(t.lenders.map((l) => l.col)).toEqual([0, 1, 2]);
    expect(t.rows[0]).toEqual({ row: 1, label: "CONTACT NUMBER/S", cells: ["555-1", "555-2", ""] });
  });
  it("reads the dashboard's starting values, lender lists and notes", () => {
    const dash = [["PARAMETERS", "VALUES"], ["MONTHLY GROSS REVENUE ($)", 30000], ["TIME IN BUSINESS (Years)", 4], ["CREDIT SCORE MINIMUM", 600], ["NSF MAXIMUM", 5], ["POSITIONS (MINIMUM)", 2], ["POSITIONS (MAXIMUM)", 3], ["DAILY BALANCE ($)", 3000], ["AVERAGE NUMBER OF TRANSACTIONS (MONTHLY)", "AP"],
      ["Match"], ["Not 100% Match"], ["COUNT OF"], ["COMPLIANCE PERCENTAGE"], ["LIST OF LENDERS WITH 100% COMPLIANCE"],
      ["X", "", "", "A PAPER (NO POSITIONS", "B 1-3 POSITIONS", "", "", "", "", "", "Supper ISO"], ["", "", "", "CREDIBLY", "BITTY", "", "", "", "", "", "deals@isohub.us"], ["", "", "Katan"]];
    const info = dashboardInfo(dash);
    expect(info.params.map((p) => p.value)).toEqual([30000, 4, 600, 5, 2, 3, 3000, null]); // "AP" is text, so that box starts empty
    expect(info.lists.find((l) => l.title.startsWith("A PAPER"))!.items).toEqual(["CREDIBLY"]);
    expect(info.lists.find((l) => l.title === "Other lists")!.items).toEqual(["Katan"]);
    expect(info.notes).toEqual(["Supper ISO", "deals@isohub.us"]);
  });
  it("reads the trucking list without its heading", () => {
    expect(truckingList([["List of Lenders that don't fund Trucking"], ["BACKD"], [""], ["BITTY ADVANCE"]])).toEqual(["BACKD", "BITTY ADVANCE"]);
  });
});
