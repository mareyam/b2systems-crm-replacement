import type { DataStore } from "@/lib/data/store";
import { TABS, type TabName } from "@/lib/google-sheets/schema";
import { AppError, notFound } from "./errors";
import { audit } from "./audit";

/** Deletes one merchant and everything the sheet holds about them. PDFs in Drive and GoHighLevel records are not touched. */
export async function deleteMerchant(repo: DataStore, merchantId: string, confirmName: string, actor: string) {
  const merchant = await repo.get("Merchants", merchantId);
  if (!merchant) throw notFound("Merchant");
  if (confirmName.trim().toLowerCase() !== merchant.legal_name.trim().toLowerCase()) throw new AppError("The name typed does not match this merchant. Nothing was deleted.");
  const deals = (await repo.find("Deals", { merchant_id: merchantId })).map((d) => d.deal_id).filter(Boolean);
  const statements = (await Promise.all(deals.map((deal_id) => repo.find("Statements", { deal_id })))).flat().map((s) => s.statement_id).filter(Boolean);
  const emails = (await repo.find("Emails", { merchant_id: merchantId })).map((e) => e.email_id).filter(Boolean);
  let removed = 0;
  // one batch read first, so only tabs that really hold this merchant are touched (Google limits requests per minute)
  const tabs = Object.keys(TABS) as TabName[];
  const all = await repo.listMany(tabs);
  const drop = async (tab: TabName, column: string, values: string[]) => {
    const present = new Set(all[tabs.indexOf(tab)].map((r) => r[column]));
    for (const v of values) if (present.has(v)) removed += await repo.removeWhere(tab, { [column]: v });
  };
  const has = (tab: TabName, column: string) => [...TABS[tab].base, ...TABS[tab].extra].includes(column);
  await drop("Email_Attachments", "email_id", emails);
  // children first, the merchant last, so a stopped delete can simply be run again. The audit log is kept as the record.
  for (const tab of tabs.filter((t) => t !== "Merchants" && t !== "Deals" && t !== "Audit_Log")) {
    if (has(tab, "statement_id")) await drop(tab, "statement_id", statements);
    if (has(tab, "deal_id")) await drop(tab, "deal_id", deals);
    if (has(tab, "merchant_id")) await drop(tab, "merchant_id", [merchantId]);
  }
  await drop("Deals", "merchant_id", [merchantId]);
  await drop("Merchants", "merchant_id", [merchantId]);
  await audit(repo, actor, [{ merchant_id: merchantId, entity_type: "merchant", entity_id: merchantId, action: "deleted", new_value: `${deals.length} deal(s), ${removed} row(s)` }]);
  return { removed, deals: deals.length };
}

/** Deletes one deal and its statements, transactions and emails. The merchant is kept, except an unnamed upload placeholder with no other deal. */
export async function deleteDeal(repo: DataStore, dealId: string, actor: string) {
  const deal = await repo.get("Deals", dealId);
  if (!deal) throw notFound("Deal");
  const tabs = Object.keys(TABS) as TabName[];
  const all = await repo.listMany(tabs);
  const rows = (tab: TabName) => all[tabs.indexOf(tab)];
  const statements = rows("Statements").filter((s) => s.deal_id === dealId).map((s) => s.statement_id).filter(Boolean);
  const emails = rows("Emails").filter((e) => e.deal_id === dealId).map((e) => e.email_id).filter(Boolean);
  const has = (tab: TabName, column: string) => [...TABS[tab].base, ...TABS[tab].extra].includes(column);
  let removed = 0;
  const drop = async (tab: TabName, column: string, values: string[]) => {
    const present = new Set(rows(tab).map((r) => r[column]));
    for (const v of values) if (present.has(v)) removed += await repo.removeWhere(tab, { [column]: v });
  };
  await drop("Email_Attachments", "email_id", emails);
  for (const tab of tabs.filter((t) => t !== "Deals" && t !== "Merchants" && t !== "Audit_Log")) {
    if (has(tab, "statement_id")) await drop(tab, "statement_id", statements);
    if (has(tab, "deal_id")) await drop(tab, "deal_id", [dealId]);
  }
  await drop("Deals", "deal_id", [dealId]);
  const merchant = rows("Merchants").find((m) => m.merchant_id === deal.merchant_id);
  if (merchant?.legal_name.startsWith("NEW SUBMISSION") && !rows("Deals").some((d) => d.merchant_id === deal.merchant_id && d.deal_id !== dealId)) await drop("Merchants", "merchant_id", [deal.merchant_id]);
  await audit(repo, actor, [{ merchant_id: deal.merchant_id, entity_type: "deal", entity_id: dealId, action: "deleted", new_value: `${removed} row(s)` }]);
  return { removed };
}
