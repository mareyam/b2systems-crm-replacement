import { describe, expect, it, beforeEach } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { ingestStatement } from "@/lib/bank-statements/ingest";
import { loadDeal, saveAnalysis } from "@/lib/server/deals";
import { reclassify, reviewPosition, reviewRisk } from "@/lib/server/mutations";
import { parseNumber, matchLender } from "@/lib/lender-matching/match";
import { detectFunding } from "@/lib/funding/detect";
import { toCsv } from "@/lib/transactions/csv";
import { toLender } from "@/lib/google-sheets/records";
import type { FileStore } from "@/lib/google-drive/drive";
import type { Extraction } from "@/lib/bank-statements/extraction-schema";
import type { Transaction } from "@/types";
import { existingBook, extraction } from "./fixtures/book";

const DEAL = "DEAL-SAMPLE01", STM = "STM-SAMPLE-1234-202508", PDF = Buffer.from("%PDF-1.7 test"), PDF2 = Buffer.from("%PDF-1.7 rescan");
const files: FileStore = { put: async (_n, sha) => ({ id: `f-${sha.slice(0, 8)}`, link: "" }), get: async () => PDF };
let client: ReturnType<typeof localSheetsClient>, repo: Repository;
const ingest = (x: Extraction, data = PDF) => ingestStatement({ repo, files, extract: async () => x }, { dealId: DEAL, filename: "s.pdf", data, actor: "test" });
const aug = async () => (await loadDeal(repo, DEAL)).recon.find((r) => r.statement.statement_id === STM)!.result;
beforeEach(async () => { client = localSheetsClient(null, existingBook()); repo = new Repository(client, 0); });

describe("sample statement (invented data)", () => {
  const expected = { txCount: 67, totalCredits: 22134.06, totalDebits: 14909.14, netChange: 7224.92, calculatedClosing: 17224.92, difference: 0, status: "PASS" };
  it("reproduces expected figures from spreadsheet-shaped data", async () => {
    const d = await loadDeal(repo, DEAL);
    expect(await aug()).toMatchObject(expected);
    expect(d.statements[0]).toMatchObject({ opening_balance: 10000, closing_balance: 17224.92 });
    expect(d.underwriting.get("true_monthly_revenue")).toBe(22134.06);
    expect(d.underwriting.get("monthly_expenses")).toBe(10365.09); // unclassified debits wait for manual review
  });
  it("keeps a person's classification when the statement is reprocessed", async () => {
    await repo.setupSchema();
    await ingest(extraction("aug"));
    const t = (await repo.find("Transactions", { statement_id: STM }))[0];
    await repo.update("Transactions", [{ id: t.tx_id, set: { classification: "Excluded" } }]);
    await ingestStatement({ repo, files, extract: async () => extraction("aug") }, { dealId: DEAL, filename: "s.pdf", data: PDF, actor: "test", reprocess: true });
    expect((await repo.get("Transactions", t.tx_id))!.classification).toBe("Excluded");
  });
  it("reconciles sections, daily balances and average balance after extraction", async () => {
    await repo.setupSchema();
    await ingest(extraction("aug"));
    const r = await aug();
    expect(r).toMatchObject({ ...expected, sectionResult: "pass", daily: "pass", count: "pass", daysMatched: "20 of 20" });
    expect(Math.abs(r.averageDailyBalance! - 13471.57)).toBeLessThan(0.02);
  });
});

describe("persistence and duplicate prevention", () => {
  beforeEach(async () => { await repo.setupSchema(); });
  it("setup preserves every existing cell and is repeatable", async () => {
    client = localSheetsClient(null, existingBook()); repo = new Repository(client, 0);
    await repo.setupSchema(); expect(await repo.setupSchema()).toEqual([]);
    const after = await client.book();
    for (const [tab, rows] of Object.entries(existingBook())) rows.forEach((row, i) => expect(after[tab][i].slice(0, row.length)).toEqual(row));
  });
  it("refuses uploads before setup without writing records", async () => {
    client = localSheetsClient(null, existingBook()); repo = new Repository(client, 0);
    await expect(ingest(extraction("aug"))).rejects.toThrow(/setup/);
    expect(await client.book()).toEqual(existingBook());
  });
  it("reprocessing existing and new statements adds no duplicates", async () => {
    const first = await ingest(extraction("aug"));
    expect(first).toMatchObject({ statementId: STM, added: 0, alreadyPresent: 67 });
    const changed = extraction("aug"); changed.transactions.forEach((t) => (t.description = t.description.replace("SQUARE", "SQUA RE")));
    expect((await ingest(changed, PDF2)).added).toBe(0);
    expect((await ingest(extraction("oct"), Buffer.from("%PDF- oct"))).added).toBe(67);
    expect((await ingest(extraction("oct"), Buffer.from("%PDF- oct"))).added).toBe(0);
    const tx = await repo.list("Transactions");
    expect(tx).toHaveLength(134); expect(new Set(tx.map((t) => t.tx_id)).size).toBe(134);
    expect(await repo.list("Statements")).toHaveLength(2);
    expect(await repo.list("Accounts")).toHaveLength(1);
    expect((await loadDeal(repo, DEAL)).recon.map((r) => r.result.status)).toEqual(["PASS", "PASS"]);
  });
  it("rejects a reprocess that would break a reconciled statement", async () => {
    const bad = extraction("aug"); bad.transactions.push({ ...bad.transactions[0], amount: 999 });
    await expect(ingest(bad)).rejects.toThrow(/break/);
    expect(await repo.list("Transactions")).toHaveLength(67);
  });
  it("does not invent missing values", async () => {
    const x = extraction("oct"); x.transactions[0].amount = null;
    const r = await ingest(x);
    expect(r.added).toBe(66); expect(r.warnings.join()).toMatch(/amount/); expect(r.reconciliation).toBe("FAIL");
  });
  it("records failed extractions as jobs", async () => {
    const x = extraction("oct"); x.transactions = [];
    await expect(ingest(x)).rejects.toThrow(/No usable transactions/);
    expect((await repo.list("Jobs"))[0].status).toBe("failed");
  });
  it("persists edits across a fresh repository, keeps originals, logs and detects conflicts", async () => {
    const before = (await repo.list("Transactions"))[0];
    const item = { txId: before.tx_id, expected: before.classification };
    await reclassify(repo, { items: [item], category: "transfer", reason: "t", actor: "test" });
    const fresh = new Repository(client, 0);
    const after = (await fresh.get("Transactions", before.tx_id))!;
    expect(after).toMatchObject({ classification: "Transfers", original_classification: before.original_classification, description: before.description, amount: before.amount });
    expect(await fresh.list("Classification_Log")).toHaveLength(1);
    expect(await fresh.list("Audit_Log")).not.toHaveLength(0);
    await expect(reclassify(fresh, { items: [item], category: "true_revenue", reason: "", actor: "b" })).rejects.toThrow(/changed by someone else/);
    await reclassify(fresh, { items: [{ txId: before.tx_id, expected: "Transfers" }], category: null, reason: "", actor: "b" });
    expect((await fresh.get("Transactions", before.tx_id))!.classification).toBe(before.original_classification);
  });
  it("rejects a debit-only category on a credit", async () => {
    const c = (await repo.list("Transactions")).find((t) => t.direction === "credit")!;
    await expect(reclassify(repo, { items: [{ txId: c.tx_id, expected: c.classification }], category: "payroll", reason: "", actor: "t" })).rejects.toThrow(/not valid/);
  });
  it("saves analysis idempotently, preserves reviews and the sheet's note block", async () => {
    await saveAnalysis(repo, DEAL, "t");
    const d = await loadDeal(repo, DEAL);
    const pos = d.positions[0], flag = d.risks.find((f) => f.category !== "Unverified obligations")!;
    await reviewPosition(repo, DEAL, pos.position_id, "confirmed", "t");
    await reviewRisk(repo, DEAL, flag.flag_id, "acknowledged", "t");
    const count = async () => Object.fromEntries(await Promise.all((["Reconciliation", "Funding_Positions", "Underwriting_Metrics", "Risk_Flags"] as const).map(async (t) => [t, (await repo.list(t)).length])));
    await saveAnalysis(repo, DEAL, "t"); const a = await count(); await saveAnalysis(repo, DEAL, "t");
    expect(await count()).toEqual(a); expect(a.Reconciliation).toBe(1);
    expect((await repo.get("Funding_Positions", pos.position_id)).verification_status).toBe("confirmed");
    expect((await repo.get("Risk_Flags", flag.flag_id)).review_status).toBe("acknowledged");
    expect((await repo.get("Reconciliation", `REC-${STM}`)).daily_balance_days_matched).toBe("20 of 20");
    expect((await client.book()).Reconciliation.some((r) => String(r[0]).startsWith("Live check"))).toBe(true);
  });
  it("concurrent creates of one id write a single row", async () => {
    const rec = { audit_id: "AUD-1", entity_type: "x" };
    await Promise.all([repo.create("Audit_Log", [rec]), repo.create("Audit_Log", [rec])]);
    expect(await repo.list("Audit_Log")).toHaveLength(1);
  });
});

describe("funding detection", () => {
  it("flags a collector for review and ignores ordinary recurring bills", async () => {
    const d = await loadDeal(repo, DEAL);
    const names = d.positions.map((p) => p.funder_name);
    expect(names.some((n) => n.includes("EXAMPLE RECOVERY"))).toBe(true);
    expect(names.some((n) => /SQUARE|GROCER|BEVERAGE|IRS/.test(n))).toBe(false);
    expect(d.positions.every((p) => p.verification_status === "unverified")).toBe(true);
    expect(d.underwriting.get("monthly_debt_obligations")).not.toBeNull();
  });
  it("never subtracts a confirmed position twice and keeps uncounted payments visible", async () => {
    await repo.setupSchema();
    const before = await loadDeal(repo, DEAL);
    const collector = before.positions.find((p) => p.funder_name.includes("RECOVERY"))!;
    await reviewPosition(repo, DEAL, collector.position_id, "confirmed", "t");
    const after = await loadDeal(repo, DEAL);
    expect(after.underwriting.get("repayment_capacity")).toBe(before.underwriting.get("repayment_capacity"));
    await reviewPosition(repo, DEAL, collector.position_id, "unverified", "t");
    const row = after.transactions.find((t) => t.tx_id === collector.supporting_tx_ids[0])!;
    await reclassify(repo, { items: [{ txId: row.tx_id, expected: row.classification }], category: "funding_payment", reason: "", actor: "t" });
    expect((await loadDeal(repo, DEAL)).underwriting.get("unverified_obligations")).toBeGreaterThan(0);
  });
  it("estimates weekly obligations", () => {
    const tx = [1, 8, 15, 22].map((day) => ({ tx_id: `T${day}`, date: `2025-08-${String(day).padStart(2, "0")}`, description: "ACME CAPITAL ACH", amount: -300, direction: "debit", classification: "", check_number: "" }) as unknown as Transaction);
    expect(detectFunding("D", tx)[0]).toMatchObject({ frequency: "weekly", payment_count: 4, est_monthly_repayment: 1300, confidence: "high" });
  });
});

describe("lender matching and export", () => {
  const lender = (o: Record<string, string>) => toLender({ lender_id: "L", lender_name: "Test Lender", min_monthly_revenue: "", min_time_in_business_months: "", min_credit_score: "", min_avg_daily_balance: "", max_nsf_per_month: "", max_negative_days: "", max_existing_positions: "", restricted_industries: "", allowed_states: "", ...o });
  const run = async (o: Record<string, string>) => { const d = await loadDeal(repo, DEAL); return matchLender(lender(o), d.merchant, d.underwriting, 0, 0, true); };
  it("parses common amounts only", () => { expect([parseNumber("$15,000"), parseNumber("15k"), parseNumber("about 15k")]).toEqual([15000, 15000, null]); });
  it("distinguishes eligible, ineligible and review", async () => {
    expect((await run({ min_monthly_revenue: "$20,000", allowed_states: "IL, MO" })).status).toBe("Eligible");
    expect((await run({ min_monthly_revenue: "50000" })).status).toBe("Ineligible");
    expect((await run({ min_credit_score: "600" })).status).toBe("Potentially eligible / needs review");
    expect((await run({})).status).toBe("Potentially eligible / needs review");
    expect((await run({ restricted_industries: "Restaurants" })).status).toBe("Ineligible");
  });
  it("neutralises spreadsheet formulas in CSV", () => {
    expect(toCsv([{ description: "=HYPERLINK(1)", category: "", classification: "Expense", amount: -1, pdf_section: "", date: "d" } as Transaction])).toContain(`"'=HYPERLINK(1)"`);
  });
});
