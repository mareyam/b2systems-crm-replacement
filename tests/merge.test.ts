import { describe, expect, it, beforeEach } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { loadDeal } from "@/lib/server/deals";
import { mergeDeals } from "@/lib/server/mutations";
import { ingestStatement } from "@/lib/bank-statements/ingest";
import type { FileStore } from "@/lib/google-drive/drive";
import { invented } from "./scenario";

const files: FileStore = { put: async (_n, sha) => ({ id: `f-${sha.slice(0, 8)}`, link: "" }), get: async () => Buffer.alloc(0) };
let repo: Repository;
const mk = async (m: string, d: string, name: string) => {
  const now = new Date().toISOString();
  await repo.create("Merchants", [{ merchant_id: m, legal_name: name, created_at: now }]);
  await repo.create("Deals", [{ deal_id: d, merchant_id: m, status: "processing", created_at: now, updated_at: now }]);
};
const up = (deal: string, acct: string, month: string, tag: string) => ingestStatement({ repo, files, extract: async () => invented(acct, month, 4000) }, { dealId: deal, filename: `${tag}.pdf`, data: Buffer.from(`%PDF-1.4 ${tag}`), actor: "test" });
beforeEach(async () => { repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema(); });

describe("merge deals", () => {
  it("moves a half-finished deal's statement into the main deal without changing any ID", async () => {
    await mk("MER-A", "DEAL-A", "REAL CO"); await mk("MER-B", "DEAL-B", "NEW SUBMISSION 123");
    await up("DEAL-A", "2637", "2026-09", "sep"); await up("DEAL-B", "2637", "2026-08", "aug");
    const before = (await repo.list("Transactions")).filter((t) => t.deal_id === "DEAL-B").map((t) => t.tx_id).sort();
    const r = await mergeDeals(repo, "DEAL-B", "DEAL-A", "test");
    expect(r.statements).toBe(1); expect(r.transactions).toBe(before.length);
    const a = await loadDeal(repo, "DEAL-A");
    expect(a.statements).toHaveLength(2); expect(a.issues).toEqual([]);
    expect(a.transactions.filter((t) => before.includes(t.tx_id))).toHaveLength(before.length);
    expect(new Set(a.transactions.map((t) => t.merchant_id))).toEqual(new Set(["MER-A"]));
    expect(new Set(a.transactions.map((t) => t.account_id)).size).toBe(1);
    expect((await repo.get("Deals", "DEAL-B"))!).toMatchObject({ status: "merged", source_ref: "Merged into DEAL-A" });
    expect((await repo.list("Statement_Checks")).every((c) => c.merchant_id === "MER-A")).toBe(true);
  });
  it("refuses when the target already has that month, and when merging a deal into itself", async () => {
    await mk("MER-A", "DEAL-A", "REAL CO"); await mk("MER-B", "DEAL-B", "OTHER");
    await up("DEAL-A", "2637", "2026-09", "a"); await up("DEAL-B", "2637", "2026-09", "b");
    await expect(mergeDeals(repo, "DEAL-B", "DEAL-A", "t")).rejects.toThrow(/already has a statement/);
    await expect(mergeDeals(repo, "DEAL-A", "DEAL-A", "t")).rejects.toThrow(/different deal/);
    expect((await repo.get("Deals", "DEAL-B"))!.status).toBe("processing");
  });
});
