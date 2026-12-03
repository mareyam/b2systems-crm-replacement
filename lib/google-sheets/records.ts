import type { Deal, FundingPosition, Lender, Merchant, Account, Row, Statement, StatementChecks, Transaction, RiskFlag } from "@/types";
const num = (v: string | undefined) => { if (v === undefined || v.trim() === "") return null; const n = Number(v.replace(/[$,]/g, "")); return Number.isFinite(n) ? n : null; };
const json = <T>(v: string | undefined, d: T): T => { try { return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const ids = (v: string) => (v ? v.split(",").filter((x) => x && !x.startsWith("…")) : []);
const pad = <T>(r: Row, keys: string) => ({ ...Object.fromEntries(keys.split(" ").map((k) => [k, ""])), ...r }) as unknown as T;

export const toMerchant = (r: Row) => pad<Merchant>(r, "email phone time_in_business_months credit_score updated_at trade_name entity_type incorporation_date website city zip country home_based tax_id_last4 monthly_revenue nsf_max positions_min positions_max daily_balance ghl_contact_id");
export const toDeal = (r: Row) => r as unknown as Deal;
export const toAccount = (r: Row) => r as unknown as Account;
export const toLender = (r: Row) => pad<Lender>(r, "source_note min_funding max_funding");
export const toStatement = (r: Row): Statement => ({ ...(r as unknown as Statement), opening_balance: num(r.opening_balance), closing_balance: num(r.closing_balance), page_count: num(r.page_count), tx_count: num(r.tx_count) });
export function toTransaction(r: Row): Transaction {
  const raw = num(r.amount);
  if (raw === null) throw new Error(`Transaction ${r.tx_id} has an unreadable amount "${r.amount}"`);
  const direction = r.direction.toLowerCase() === "credit" ? "credit" : r.direction.toLowerCase() === "debit" ? "debit" : raw >= 0 ? "credit" : "debit";
  return { ...(r as unknown as Transaction), direction, amount: direction === "credit" ? Math.abs(raw) : -Math.abs(raw), pdf_page: num(r.pdf_page), running_balance: num(r.running_balance) };
}
export const toChecks = (r: Row): StatementChecks => ({ statement_id: r.statement_id, sections: json(r.sections_json, []), daily_balances: {}, bank_average_balance: num(r.bank_average_balance), summary_tx_count: num(r.summary_tx_count), extraction_warnings: json(r.warnings_json, []) });
/** Statement checks plus the statement's rows from Daily_Balances. */
export const joinChecks = (checks: Row[], balances: Row[]): StatementChecks[] => checks.map((r) => ({ ...toChecks(r),
  daily_balances: Object.fromEntries(balances.filter((b) => b.statement_id === r.statement_id && num(b.balance) !== null).map((b) => [b.date, num(b.balance)!])) }));
export const fromChecks = (c: StatementChecks) => ({ statement_id: c.statement_id, sections_json: JSON.stringify(c.sections), bank_average_balance: c.bank_average_balance, summary_tx_count: c.summary_tx_count, warnings_json: JSON.stringify(c.extraction_warnings), updated_at: new Date().toISOString() });
export const toPosition = (r: Row): FundingPosition => ({ ...(r as unknown as FundingPosition), payment_amount: num(r.payment_amount) ?? 0, est_monthly_repayment: num(r.est_monthly_repayment) ?? 0, payment_count: num(r.payment_count) ?? 0, supporting_tx_ids: ids(r.supporting_tx_ids), verification_status: (r.verification_status || "unverified") as FundingPosition["verification_status"] });
export const toFlag = (r: Row): RiskFlag => ({ ...(r as unknown as RiskFlag), supporting_tx_ids: ids(r.supporting_tx_ids) });
