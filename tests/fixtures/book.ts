/** Test-only: builds data shaped like the existing spreadsheet from the previous HTML app's embedded statements. */
import data from "./sample.json";
import type { Cell } from "@/lib/google-sheets/client";
import { TABS, type TabName } from "@/lib/google-sheets/schema";
import type { Extraction } from "@/lib/bank-statements/extraction-schema";

export type Fixture = (typeof data)[number];
export const fixture = (id: "aug" | "oct") => data.find((d) => d.id === id)!;

export function extraction(id: "aug" | "oct"): Extraction {
  const f = fixture(id), s = f.summary as Record<string, number[]>;
  const sec = (label: string, sections: string[], ...keys: string[]) => ({ label, transaction_sections: sections, count: keys.reduce((a, k) => a + s[k][0], 0), amount: Math.round(keys.reduce((a, k) => a + s[k][1], 0) * 100) / 100 });
  return {
    bank_name: "Sample Bank", account_holder: "SAMPLE GRILL LLC", account_last4: f.acct.slice(-4), period_start: f.start, period_end: f.end,
    opening_balance: f.bf, closing_balance: f.endBal, bank_average_balance: f.avgLedger, page_count: 6,
    summary_sections: [sec("Credit activity", ["Credit activity"], "Credits"), sec("Automatic deposits", ["Automatic deposits"], "Automatic Deposits"), sec("Electronic debits", ["Electronic debits"], "Automatic Withdrawals", "Card Activity"), sec("Checks and other debits", ["Checks and other debits"], "Debits")],
    daily_balances: Object.entries(f.daily).map(([date, balance]) => ({ date, balance: balance as number })),
    transactions: f.rows.map((r) => ({ date: r.d, description: r.n, amount: Math.abs(r.a), direction: r.a > 0 ? ("credit" as const) : ("debit" as const), section: r.s, page: 1, check_number: r.n.match(/^Check (\d+)/)?.[1] ?? null, running_balance: null, source_text: `${r.d} ${r.n} ${Math.abs(r.a)}`, confidence: "high" as const })),
    warnings: [],
  };
}

/** Original columns only (no appended ones), legacy classification labels, August only. */
export function existingBook(): Record<string, Cell[][]> {
  const book: Record<string, Cell[][]> = {};
  for (const [tab, def] of Object.entries(TABS)) if (tab !== "Statement_Checks") book[tab] = [[...def.base]];
  const add = (tab: TabName, o: Record<string, Cell>) => book[tab].push(TABS[tab].base.map((c) => o[c] ?? ""));
  const at = "2025-12-01T00:00:00Z", f = fixture("aug");
  add("Merchants", { merchant_id: "MER-SAMPLE", legal_name: "SAMPLE GRILL LLC", industry: "Restaurants and Food Services", state: "IL", created_at: at });
  add("Deals", { deal_id: "DEAL-SAMPLE01", merchant_id: "MER-SAMPLE", status: "test case", created_at: at, updated_at: at });
  add("Accounts", { account_id: "ACC-SAMPLE-1234", merchant_id: "MER-SAMPLE", bank_name: "Sample Bank", account_last4: 1234, account_holder: "SAMPLE GRILL LLC", created_at: at });
  add("Statements", { statement_id: "STM-SAMPLE-1234-202508", deal_id: "DEAL-SAMPLE01", account_id: "ACC-SAMPLE-1234", period_start: f.start, period_end: f.end, opening_balance: f.bf, closing_balance: f.endBal, pdf_filename: f.file, page_count: 6, tx_count: 67, status: "extracted - PDF not yet uploaded to Drive", processed_at: at });
  f.rows.forEach((r, i) => { const cls = r.a > 0 && /^SQUARE/.test(r.n) ? "Revenue - card settlement" : r.a > 0 ? "Revenue - check deposit" : "Expense";
    add("Transactions", { tx_id: `TX-fixture${String(i).padStart(4, "0")}`, statement_id: "STM-SAMPLE-1234-202508", deal_id: "DEAL-SAMPLE01", account_id: "ACC-SAMPLE-1234", date: r.d, description: r.n, amount: r.a, direction: r.a > 0 ? "credit" : "debit", pdf_section: r.s, pdf_page: 1, check_number: r.n.match(/^Check (\d+)/)?.[1] ?? "", category: "legacy", classification: cls, original_classification: cls, extraction_confidence: "high", created_at: at, updated_at: at }); });
  add("Reconciliation", { recon_id: "REC-STM-SAMPLE-1234-202508", statement_id: "STM-SAMPLE-1234-202508", daily_balance_days_matched: "20 of 20", status: "PASS" });
  book.Reconciliation.push([], ["Live check from Transactions tab (formulas)", "Sheet value", "Expected", "Result"], ["Transaction rows", 91, 91, "PASS"]);
  return book;
}
