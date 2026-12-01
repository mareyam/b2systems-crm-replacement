import { describe, expect, it, beforeEach } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { backfillMerchantIds } from "@/lib/data/migrate";
import { loadDeal, saveAnalysis } from "@/lib/server/deals";
import { reclassify } from "@/lib/server/mutations";
import { resolveReview } from "@/lib/server/reviews";
import { ingestStatement } from "@/lib/bank-statements/ingest";
import { effectiveCategory } from "@/lib/transactions/classify";
import type { FileStore } from "@/lib/google-drive/drive";
import { existingBook } from "./fixtures/book";
import { invented, twoMerchantScenario } from "./scenario";

const DEAL = "DEAL-SAMPLE01";
let stored = 0;
const files: FileStore = { put: async (_n, sha) => (stored++, { id: `f-${sha.slice(0, 8)}`, link: "" }), get: async () => Buffer.alloc(0) };
let client: ReturnType<typeof localSheetsClient>, repo: Repository;
beforeEach(async () => { client = localSheetsClient(null, existingBook()); repo = new Repository(client, 0); stored = 0; });
const ready = async () => { await repo.setupSchema(); await backfillMerchantIds(repo, true); };

describe("migration", () => {
  it("fills merchant IDs only, keeps every existing value and ID, and is repeatable", async () => {
    await repo.setupSchema();
    const preview = await backfillMerchantIds(repo, false);
    expect(preview.find((r) => r.tab === "Transactions")!.fill).toBe(67);
    expect((await repo.list("Transactions"))[0].merchant_id).toBe("");
    await backfillMerchantIds(repo, true);
    expect((await backfillMerchantIds(repo, true)).every((r) => r.fill === 0)).toBe(true);
    const after = await client.book();
    for (const [tab, rows] of Object.entries(existingBook())) rows.forEach((row, y) => expect(after[tab][y].slice(0, row.length)).toEqual(row));
    expect((await repo.list("Transactions")).every((t) => t.merchant_id === "MER-SAMPLE")).toBe(true);
  });
  it("blocks writes on an outdated sheet without changing it", async () => {
    const t = (await repo.list("Transactions"))[0];
    await expect(reclassify(repo, { items: [{ txId: t.tx_id, expected: t.classification }], category: "transfer", reason: "", actor: "t" })).rejects.toThrow(/setup/);
    await expect(saveAnalysis(repo, DEAL, "t")).rejects.toThrow(/setup/);
    expect(await client.book()).toEqual(existingBook());
  });
});

describe("two merchants, multiple statements", () => {
  it("keeps each merchant's data and results separate", async () => {
    await ready();
    const checks = await twoMerchantScenario(repo, files, "OFFLINE");
    expect(checks.filter((c) => !c.ok).map((c) => `${c.name} [${c.detail}]`).join("\n")).toBe("");
    expect(checks.length).toBeGreaterThan(20);
    expect((await loadDeal(repo, DEAL)).transactions).toHaveLength(67);
    expect(stored).toBe(5); // refused and repeated files were never stored
  });
  it("excludes and reports rows whose IDs conflict, and refuses to save", async () => {
    await ready(); await twoMerchantScenario(repo, files, "X");
    const foreign = (await repo.find("Transactions", { deal_id: "DEAL-TEST-X-B" }))[0];
    await repo.update("Transactions", [{ id: foreign.tx_id, set: { deal_id: "DEAL-TEST-X-A" } }]);
    const a = await loadDeal(repo, "DEAL-TEST-X-A");
    expect(a.transactions).toHaveLength(6);
    expect(a.issues.join()).toContain(foreign.tx_id);
    expect(a.underwriting.get("true_monthly_revenue")).toBe(4000);
    await expect(saveAnalysis(repo, "DEAL-TEST-X-A", "t")).rejects.toThrow(/conflicting/);
  });
});

describe("underwriting separation and history", () => {
  it("recognises the legacy check deposit label", () => expect(effectiveCategory({ classification: "Check deposit", description: "DEPOSIT", amount: 1 })).toBe("check_deposit"));
  it("separates debit types so they add up to total expenses", async () => {
    const u = (await loadDeal(repo, DEAL)).underwriting, v = (n: string) => u.get(n)!;
    expect(v("potential_funding_payments")).toBeGreaterThan(0);
    expect(v("operating_expenses") + v("debt_payments") + v("potential_funding_payments") + v("unresolved_debits")).toBeCloseTo(v("monthly_expenses"), 2);
  });
  it("adds a run only when results change and keeps earlier runs", async () => {
    await ready();
    const runs = async () => new Set((await repo.list("Underwriting_Metrics")).map((m) => m.run_id)).size;
    await saveAnalysis(repo, DEAL, "t"); await saveAnalysis(repo, DEAL, "t");
    expect(await runs()).toBe(1);
    const first = await repo.list("Underwriting_Metrics");
    const t = (await repo.list("Transactions")).find((x) => x.direction === "credit")!;
    await reclassify(repo, { items: [{ txId: t.tx_id, expected: t.classification }], category: "transfer", reason: "", actor: "t" });
    await saveAnalysis(repo, DEAL, "t");
    expect(await runs()).toBe(2);
    expect((await repo.list("Underwriting_Metrics")).slice(0, first.length)).toEqual(first);
  });
});

describe("extraction reviews", () => {
  it("queues a rejected row and adds it once corrected", async () => {
    await ready();
    const x = invented("1234", "2025-01", 4000); x.transactions[0].amount = null;
    const input = { dealId: DEAL, filename: "r.pdf", data: Buffer.from("%PDF- review"), actor: "t" };
    const deps = { repo, files, extract: async () => x };
    await ingestStatement(deps, input);
    const [r] = await repo.list("Extraction_Reviews");
    expect(r).toMatchObject({ merchant_id: "MER-SAMPLE", status: "open", tx_id: "" });
    const correction = { date: "2025-01-05", description: "SQUARE PYMT PROC", amount: 4000, direction: "credit" as const };
    await resolveReview(repo, { reviewId: r.review_id, action: "correct", correction, actor: "t" });
    await expect(resolveReview(repo, { reviewId: r.review_id, action: "correct", correction, actor: "t" })).rejects.toThrow(/already/);
    expect((await repo.find("Transactions", { statement_id: r.statement_id }))).toHaveLength(3);
    expect((await loadDeal(repo, DEAL)).recon.find((s) => s.statement.statement_id === r.statement_id)!.result.status).toBe("PASS");
    await ingestStatement(deps, { ...input, reprocess: true });
    expect((await repo.find("Transactions", { statement_id: r.statement_id }))).toHaveLength(3);
    expect(await repo.list("Extraction_Reviews")).toHaveLength(1);
  });
});
