/** Two invented merchants with two statements each. Shared by the offline test and the live copy test. */
import { createHash } from "node:crypto";
import type { DataStore } from "@/lib/data/store";
import type { FileStore } from "@/lib/google-drive/drive";
import type { Extraction } from "@/lib/bank-statements/extraction-schema";
import { ingestStatement } from "@/lib/bank-statements/ingest";
import { loadDeal, saveAnalysis } from "@/lib/server/deals";

export function invented(account: string, month: string, base: number): Extraction {
  const rows = [["05", "SQUARE PYMT PROC", base, "credit"], ["10", "SAMPLE GROCER SUPPLY", base / 4, "debit"], ["20", "SAMPLE PAYROLL", base / 5, "debit"]] as const;
  const close = 1000 + base - base / 4 - base / 5;
  return { bank_name: "Sample Bank", account_holder: "TEST ONLY", account_last4: account, period_start: `${month}-01`, period_end: `${month}-28`, opening_balance: 1000, closing_balance: close, bank_average_balance: null, page_count: 1, summary_sections: [],
    daily_balances: [{ date: `${month}-05`, balance: 1000 + base }, { date: `${month}-10`, balance: 1000 + base - base / 4 }, { date: `${month}-20`, balance: close }],
    transactions: rows.map(([day, description, amount, direction]) => ({ date: `${month}-${day}`, description, amount, direction, section: "Activity", page: 1, check_number: null, running_balance: null, source_text: `${day} ${description} ${amount}`, confidence: "high" as const })), warnings: [] };
}

export interface Check { name: string; ok: boolean; detail: string }
export async function twoMerchantScenario(repo: DataStore, files: FileStore, tag: string) {
  const checks: Check[] = [], check = (name: string, ok: boolean, detail = "") => checks.push({ name, ok, detail });
  const snapshot = async () => (await repo.list("Transactions")).map((t) => JSON.stringify(t));
  const original = await snapshot();
  const people = [{ key: "A", account: "1111", base: 4000 }, { key: "B", account: "2222", base: 10000 }].map((p) => ({ ...p, merchantId: `MER-TEST-${tag}-${p.key}`, dealId: `DEAL-TEST-${tag}-${p.key}` }));
  const now = new Date().toISOString();
  for (const p of people) {
    await repo.create("Merchants", [{ merchant_id: p.merchantId, legal_name: `TEST MERCHANT ${p.key} (${tag})`, created_at: now }]);
    await repo.create("Deals", [{ deal_id: p.dealId, merchant_id: p.merchantId, status: "test case", created_at: now, updated_at: now }]);
  }
  let calls = 0;
  const pdf = (s: string) => Buffer.from(`%PDF-1.4\n% invented test file ${tag} ${s}\n%%EOF`);
  const upload = (p: (typeof people)[number], month: string, file = p.key + month) =>
    ingestStatement({ repo, files, extract: async () => (calls++, invented(p.account, month, p.base)) }, { dealId: p.dealId, filename: `${tag}-${file}.pdf`, data: pdf(file), actor: "scenario" });
  let afterFirst: string[] = [];
  for (const p of people) {
    await upload(p, "2025-01");
    if (p.key === "A") afterFirst = await snapshot();
    await upload(p, "2025-02");
  }
  const final = await snapshot();
  check("Earlier transactions are unchanged by later uploads", [...original, ...afterFirst].every((t) => final.includes(t)), `${original.length} pre-existing`);
  const before = calls, again = await upload(people[0], "2025-01");
  check("Same file again is detected without extraction", again.duplicate === true && calls === before);
  const crossed = await upload(people[1], "2025-01", "A2025-01").then(() => "", (e: Error) => e.message);
  check("Same file on another merchant is refused before extraction", /different merchant/.test(crossed) && calls === before, crossed);
  const rescan = await upload(people[0], "2025-02", "A-rescan");
  check("Same account period from a new file adds no rows", !rescan.duplicate && rescan.added === 0);
  check("Transaction count unchanged by duplicates", (await snapshot()).length === final.length);
  // the upload route saves the analysis after each processed statement
  for (const p of people) await saveAnalysis(repo, p.dealId, "scenario");
  for (const p of people) {
    const d = await loadDeal(repo, p.dealId);
    check(`Merchant ${p.key}: 2 statements, 6 transactions`, d.statements.length === 2 && d.transactions.length === 6, `${d.statements.length}/${d.transactions.length}`);
    check(`Merchant ${p.key}: only own IDs`, d.transactions.every((t) => t.merchant_id === p.merchantId && t.deal_id === p.dealId) && d.accounts.every((a) => a.merchant_id === p.merchantId) && !d.issues.length);
    check(`Merchant ${p.key}: own revenue`, d.underwriting.get("true_monthly_revenue") === p.base, String(d.underwriting.get("true_monthly_revenue")));
    check(`Merchant ${p.key}: statements reconcile`, d.recon.every((r) => r.result.status === "PASS" && r.result.daily === "pass"));
    const metrics = await repo.find("Underwriting_Metrics", { deal_id: p.dealId });
    check(`Merchant ${p.key}: results saved under own IDs`, metrics.length > 0 && metrics.every((m) => m.merchant_id === p.merchantId) && metrics.some((m) => m.metric_name === "monthly_revenue" && m.period_month === "2025-01" && Number(m.value) === p.base));
    for (const tab of ["Statements", "Daily_Balances", "Reconciliation", "Risk_Flags", "Jobs", "Audit_Log"] as const) {
      const mine = (await repo.list(tab)).filter((r) => r.merchant_id === p.merchantId);
      const others = (await repo.list(tab)).filter((r) => r.deal_id === p.dealId && r.merchant_id !== p.merchantId);
      if (tab !== "Risk_Flags") check(`Merchant ${p.key}: ${tab} carries merchant ID`, mine.length > 0 && !others.length, String(mine.length));
    }
  }
  return checks;
}
