import { describe, expect, it } from "vitest";
import { underwrite } from "@/lib/underwriting/metrics";
import { processorName, revenueBySource } from "@/lib/transactions/processors";
import { LABEL } from "@/lib/transactions/categories";
import { suggest } from "@/lib/transactions/classify";
import { detectFunding } from "@/lib/funding/detect";
import { duplicateChecks } from "@/lib/bank-statements/ingest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import type { Statement, Transaction } from "@/types";

let n = 0;
const tx = (date: string, description: string, amount: number, extra: Partial<Transaction> = {}): Transaction => {
  const c = LABEL[suggest(description, amount).key];
  return { tx_id: `T${++n}`, statement_id: "S1", deal_id: "D", account_id: "A", merchant_id: "M", date, description, amount, direction: amount > 0 ? "credit" : "debit", check_number: "", classification: c, original_classification: c, category: c, ...extra } as unknown as Transaction;
};
const stmt = { statement_id: "S1", deal_id: "D", account_id: "A", merchant_id: "M", period_start: "2026-08-01", period_end: "2026-08-31", opening_balance: 1000, closing_balance: 0 } as unknown as Statement;
const run = (transactions: Transaction[]) => underwrite({ statements: [stmt], transactions, checks: [], positions: [] });

describe("audit fixes", () => {
  it("treats SHIFT and SHIFT4 as one processor", () => {
    expect(processorName("SHIFT4 PYMT PROC 12345")).toBe(processorName("SHIFT PYMT PROC"));
    const r = revenueBySource([tx("2026-08-02", "SHIFT4 PYMT PROC", 100), tx("2026-08-03", "SHIFT PYMT PROC", 50)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: "SHIFT4", count: 2, amount: 150, share: 100 });
  });

  it("repayment capacity is not the same metric as net cash flow", () => {
    const u = run([tx("2026-08-02", "SHIFT4 PYMT PROC", 1000), tx("2026-08-05", "SAMPLE GROCER SUPPLY", -1300)]);
    expect(u.get("net_monthly_cash_flow")).toBe(-300);
    expect(u.get("repayment_capacity")).toBe(0);
    expect(u.get("cash_flow_before_debt")).toBe(-300);
    const v = run([tx("2026-08-02", "SHIFT4 PYMT PROC", 1000), tx("2026-08-05", "SAMPLE GROCER SUPPLY", -400)]);
    expect(v.get("repayment_capacity")).toBe(600);
  });

  it("counts credit card payments once, in their own bucket", () => {
    const u = run([tx("2026-08-02", "SHIFT4 PYMT PROC", 5000), tx("2026-08-06", "AMEX EPAYMENT", -700), tx("2026-08-07", "CHASE CREDIT CRD AUTOPAY", -300), tx("2026-08-09", "SAMPLE PAYROLL", -1000)]);
    expect(u.get("credit_card_payments")).toBe(1000);
    expect(u.get("operating_expenses")).toBe(1000);
    expect(u.get("monthly_expenses")).toBe(2000);
    expect(u.get("monthly_debt_obligations")).toBe(0);
  });

  it("classifies deposits that are not revenue", () => {
    expect(suggest("OWNER DEPOSIT", 500).key).toBe("owner_contribution");
    expect(suggest("RETURNED ITEM CHARGEBACK", 40).key).toBe("returned_payment");
    expect(suggest("MERCHANT CASH ADVANCE FUNDING", 20000).key).toBe("mca_funding");
    expect(suggest("REGULAR DEPOSIT TO CHECKING", 38000).key).toBe("check_deposit");
    expect(suggest("Wire Transfer Fee", -15).key).toBe("bank_fees");
    expect(suggest("RENT PAYMENT", -2000).key).toBe("rent");
    expect(suggest("COMCAST BUSINESS", -150).key).toBe("utilities");
    const u = run([tx("2026-08-02", "OWNER DEPOSIT", 5000), tx("2026-08-03", "SHIFT4 PYMT PROC", 100)]);
    expect(u.get("true_monthly_revenue")).toBe(100);
    expect(u.get("avg_monthly_deposits")).toBe(5100);
  });

  it("follows B2: unclassified credits and incoming wires count as revenue, a wire fee is an expense", () => {
    expect(suggest("Wire Transfer From DUMMY FUNDING LLC", 2000).key).toBe("true_revenue");
    expect(suggest("ONLINE TRANSFER FROM SAVINGS", 500).key).toBe("transfer");
    const u = run([tx("2026-08-02", "POS CRE 0001 DUMMY_0001", 25), tx("2026-08-03", "Wire Transfer From DUMMY FUNDING LLC", 2000), tx("2026-08-04", "ONLINE TRANSFER FROM SAVINGS", 500), tx("2026-08-05", "Wire Transfer Fee", -15)]);
    expect(u.get("true_monthly_revenue")).toBe(2025);
    expect(u.get("monthly_expenses")).toBe(15);
    expect(u.get("unresolved_credits")).toBe(25);
  });

  it("keeps a collector-named payer unverified and a lender-named one suspected", () => {
    const rec = [1, 8, 15, 22].map((d) => tx(`2026-08-${String(d).padStart(2, "0")}`, "ATLAS RECOVERY ACH", -350));
    const cap = [1, 8, 15, 22].map((d) => tx(`2026-08-${String(d).padStart(2, "0")}`, "FAST CAPITAL FUNDING ACH", -200));
    const p = detectFunding("D", [...rec, ...cap]);
    expect(p.find((x) => x.funder_name.includes("ATLAS"))).toMatchObject({ verification_status: "unverified", confidence: "low", payment_count: 4 });
    expect(p.find((x) => x.funder_name.includes("FAST"))?.verification_status).toBe("suspected");
  });

  it("flags a repeated check number with different amounts without dropping either row", () => {
    const rows = [tx("2026-08-04", "CHECK 4164", -107.85, { check_number: "4164" }), tx("2026-08-18", "CHECK 4164", -110.32, { check_number: "4164" }), tx("2026-08-19", "CHECK 4165", -20, { check_number: "4165" })];
    const d = duplicateChecks(rows);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ num: "4164", sameAmount: false });
    expect(d[0].rows).toHaveLength(2);
  });

  it("reports lowest and highest daily balance", () => {
    const u = run([tx("2026-08-02", "SHIFT4 PYMT PROC", 1000)]);
    expect(u.get("lowest_daily_balance")).not.toBeNull();
    expect(u.get("highest_daily_balance")).not.toBeNull();
  });

  it("stores deal status history", async () => {
    const repo = new Repository(localSheetsClient(null, undefined), 0);
    await repo.setupSchema();
    await repo.create("Deal_Status_History", [{ history_id: "HIS-1", deal_id: "D", merchant_id: "M", old_status: "new", new_status: "underwriting", changed_by: "t", changed_at: "2026-08-01", note: "" }]);
    expect(await repo.find("Deal_Status_History", { deal_id: "D" })).toHaveLength(1);
  });
});

describe("zero-dollar rows", () => {
  it("are kept by the statement reader's validation, not rejected as an invalid amount", async () => {
    const { normalise } = await import("@/lib/bank-statements/ingest");
    const row = (amount: number | null, direction: "debit" | "credit" | null) => ({ date: "2026-08-31", description: "ADP TX/FINCL SVC", amount, direction, section: "", page: 1, check_number: null, running_balance: null, confidence: "high", source_text: "ADP TX/FINCL SVC -$0.00" });
    const x = { transactions: [row(0, "debit"), row(0, null), row(null, "debit"), row(12.5, null)], warnings: [], summary_sections: [], daily_balances: [] } as never;
    const r = normalise(x);
    expect(r.rows).toHaveLength(2);
    expect(r.rejected.map((j) => j.problem)).toEqual(["amount", "credit/debit direction"]);
  });
  it("do not count as duplicates of each other", async () => {
    const { findDuplicates } = await import("@/lib/reconciliation/reconcile");
    expect(findDuplicates([tx("2026-08-27", "ADP Tax", 0), tx("2026-08-27", "ADP Tax", 0)])).toHaveLength(0);
    expect(findDuplicates([tx("2026-08-27", "ADP Tax", -5), tx("2026-08-27", "ADP Tax", -5)])).toHaveLength(1);
  });
});
