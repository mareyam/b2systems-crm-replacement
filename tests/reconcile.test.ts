import { describe, expect, it } from "vitest";
import { reconcile } from "@/lib/reconciliation/reconcile";
import type { Statement, StatementChecks, Transaction } from "@/types";

const stmt = { statement_id: "S", deal_id: "D", account_id: "A", period_start: "2026-09-01", period_end: "2026-09-30", opening_balance: 1000, closing_balance: 700, tx_count: null } as unknown as Statement;
const tx = (id: string, date: string, amount: number, rb: number | null): Transaction => ({ tx_id: id, statement_id: "S", date, description: `ROW ${id}`, amount, direction: amount > 0 ? "credit" : "debit", check_number: "", pdf_section: "", running_balance: rb } as unknown as Transaction);
// listed newest first, as many bank PDFs do; two rows on Sep 2 so the day's closing balance is on the FIRST row listed
const rows = [tx("4", "2026-09-03", -50, 700), tx("3", "2026-09-02", -250, 750), tx("2", "2026-09-02", 100, 1000), tx("1", "2026-09-01", -100, 900)];
const checks = (sections: StatementChecks["sections"]): StatementChecks => ({ statement_id: "S", sections, daily_balances: {}, bank_average_balance: null, summary_tx_count: null, extraction_warnings: [] });
const line = (label: string, amount: number) => ({ label, sections: [], count: null, amount });

describe("reconciliation", () => {
  it("reads a day's closing balance correctly when the statement lists newest first", () => {
    const r = reconcile(stmt, rows, checks([]));
    expect(r.daily).toBe("pass");
    expect(r.status).toBe("PASS");
  });
  it("checks summary lines that do not name their sections against the statement's own totals", () => {
    const ok = reconcile(stmt, rows, checks([line("Opening Balance", 1000), line("Closing Balance", 700), line("Deposits", 100), line("Withdrawals", 400)]));
    expect(ok.sectionResult).toBe("pass");
    const bad = reconcile(stmt, rows, checks([line("Deposits", 999)]));
    expect(bad.sectionResult).toBe("fail");
    expect(bad.status).toBe("FAIL");
  });
  it("leaves a summary line it cannot place unverified instead of failing it", () => {
    const r = reconcile(stmt, rows, checks([line("Something else", 12)]));
    expect(r.sectionResult).toBe("unavailable");
    expect(r.status).toBe("PASS");
  });
  it("asks for a review, not a failure, when identical rows appear and the totals still balance", () => {
    const same = (id: string, rb: number) => ({ ...tx(id, "2026-09-04", -150, rb), description: "ACH PULL SAME CO" });
    const s2 = { ...stmt, opening_balance: 1000, closing_balance: 700 } as Statement;
    const r = reconcile(s2, [same("2", 700), same("1", 850)], checks([]));
    expect(r.duplicates.length).toBe(1);
    expect(r.balance).toBe("pass");
    expect(r.status).toBe("REVIEW");
  });
});
