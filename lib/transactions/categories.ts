export const CATEGORIES = [
  ["true_revenue", "True business revenue"], ["check_deposit", "Check deposits"], ["transfer", "Transfers"],
  ["loan_proceeds", "Loan proceeds"], ["funding_payment", "Existing funding payments"], ["loan_repayment", "Loan repayments"],
  ["supplier", "Supplier payments"], ["payroll", "Payroll"], ["taxes", "Taxes"], ["insurance", "Insurance"],
  ["processor_fees", "Processor fees"], ["credit_card", "Credit card payments"], ["nsf", "NSF fees"],
  ["overdraft", "Overdraft fees"], ["other_expense", "Other expenses"], ["excluded_credit", "Excluded credit"], ["unclassified", "Unclassified"],
  ["rent", "Rent"], ["utilities", "Utilities"], ["bank_fees", "Bank fees"], ["returned_payment", "Returned payments"],
  ["owner_contribution", "Owner contributions"], ["owner_withdrawal", "Owner withdrawals"], ["other_income", "Other income"], ["mca_funding", "Merchant cash advance funding"],
] as const;
export type CategoryKey = (typeof CATEGORIES)[number][0];
export const LABEL = Object.fromEntries(CATEGORIES) as Record<CategoryKey, string>;
export const CREDIT_KEYS: CategoryKey[] = ["true_revenue", "check_deposit", "transfer", "loan_proceeds", "mca_funding", "owner_contribution", "other_income", "returned_payment", "excluded_credit", "unclassified"];
export const DEBIT_KEYS: CategoryKey[] = ["funding_payment", "loan_repayment", "supplier", "payroll", "taxes", "insurance", "processor_fees", "credit_card", "nsf", "overdraft", "rent", "utilities", "bank_fees", "returned_payment", "owner_withdrawal", "transfer", "other_expense", "unclassified"];
export const REVENUE_KEYS: CategoryKey[] = ["true_revenue", "check_deposit"];
/** B2 rule: every credit counts as revenue unless classified otherwise; unclassified credits count until reviewed. */
export const countsAsRevenue = (c: CategoryKey) => REVENUE_KEYS.includes(c) || c === "unclassified";
export const allowedFor = (amount: number) => (amount > 0 ? CREDIT_KEYS : DEBIT_KEYS);
