import type { DataStore } from "./store";
import { TABS, type TabName } from "@/lib/google-sheets/schema";

const TABLES: TabName[] = ["Statements", "Transactions", "Reconciliation", "Classification_Log", "Funding_Positions", "Underwriting_Metrics", "Risk_Flags", "Lender_Matches", "Jobs"];
/** Fills blank merchant_id values from the deal or statement. Never changes a value that exists. */
export async function backfillMerchantIds(store: DataStore, apply: boolean) {
  const [deals, statements] = await store.listMany(["Deals", "Statements"]);
  const byDeal = new Map(deals.map((d) => [d.deal_id, d.merchant_id]));
  const byStatement = new Map(statements.map((s) => [s.statement_id, byDeal.get(s.deal_id)]));
  const report: { tab: TabName; fill: number; unresolved: string[] }[] = [];
  for (const tab of TABLES) {
    const idCol = TABS[tab].id;
    const blank = (await store.list(tab)).filter((r) => !r.merchant_id);
    const changes: { id: string; set: object }[] = [], unresolved: string[] = [];
    for (const r of blank) {
      const viaDeal = byDeal.get(r.deal_id), viaStatement = byStatement.get(r.statement_id);
      const id = viaDeal && viaStatement && viaDeal !== viaStatement ? undefined : viaDeal ?? viaStatement;
      if (id) changes.push({ id: r[idCol], set: { merchant_id: id } }); else unresolved.push(r[idCol]);
    }
    if (apply) await store.update(tab, changes);
    report.push({ tab, fill: changes.length, unresolved });
  }
  return report;
}
