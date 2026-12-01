import type { Row } from "@/types";

export interface DealScope { statements: Row[]; transactions: Row[]; accounts: Row[]; issues: string[] }
const dupes = (rows: Row[], key: string) => rows.map((r) => r[key]).filter((v, i, a) => a.indexOf(v) !== i);
/** A blank merchant_id is a record from before the column existed; a different one is a conflict. */
const foreign = (r: Row, merchantId: string) => !!r.merchant_id && r.merchant_id !== merchantId;

/**
 * Returns only the records whose whole chain of IDs agrees with the deal's merchant.
 * Anything inconsistent is left out of every calculation and reported.
 */
export function scopeDeal(deal: Row, all: { statements: Row[]; transactions: Row[]; accounts: Row[] }): DealScope {
  const issues: string[] = [];
  const accounts = all.accounts.filter((a) => a.merchant_id === deal.merchant_id);
  const accountIds = new Set(accounts.map((a) => a.account_id));
  for (const id of dupes(all.accounts, "account_id")) if (accountIds.has(id)) issues.push(`Account ID ${id} is used more than once`);
  const statements = all.statements.filter((s) => s.deal_id === deal.deal_id).filter((s) => {
    const why = foreign(s, deal.merchant_id) ? "names another merchant" : !accountIds.has(s.account_id) ? "uses an account that is not this merchant's" : "";
    if (why) issues.push(`Statement ${s.statement_id} ${why}; excluded`);
    return !why;
  });
  const byId = new Map(statements.map((s) => [s.statement_id, s]));
  for (const id of dupes(all.statements, "statement_id")) if (byId.has(id)) { issues.push(`Statement ID ${id} is used more than once; excluded`); byId.delete(id); }
  const repeated = new Set(dupes(all.transactions, "tx_id"));
  const transactions = all.transactions.filter((t) => {
    if (t.deal_id !== deal.deal_id && !byId.has(t.statement_id)) return false;
    const s = byId.get(t.statement_id);
    const why = !s ? "has no valid statement on this deal" : t.deal_id !== deal.deal_id ? "names another deal" : t.account_id !== s.account_id ? "has a different account from its statement"
      : foreign(t, deal.merchant_id) ? "names another merchant" : repeated.has(t.tx_id) ? "has a duplicated ID" : "";
    if (why) issues.push(`Transaction ${t.tx_id} ${why}; excluded`);
    return !why;
  });
  return { statements: statements.filter((s) => byId.has(s.statement_id)), transactions, accounts, issues };
}
