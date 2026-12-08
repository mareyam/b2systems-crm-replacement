import type { Transaction } from "@/types";
import { CATEGORIES, LABEL, REVENUE_KEYS, type CategoryKey } from "./categories";

export interface Suggestion { key: CategoryKey; reviewFlag: string }

/** Ordered, bank-agnostic description rules. First match wins. */
const DEBIT_RULES: [RegExp, CategoryKey, string?][] = [
  [/\bNSF\b|NON[- ]?SUFFICIENT|INSUFFICIENT FUNDS|RETURNED ITEM FEE/i, "nsf"],
  [/OVERDRAFT|\bOD FEE\b/i, "overdraft"],
  [/RETURNED (ITEM|CHECK|PAYMENT)|\bRETURN(ED)? ?(ACH|DEBIT)|\bNSF RETURN/i, "returned_payment", "Returned payment. Confirm which payment failed."],
  [/OWNER (DRAW|WITHDRAW)|MEMBER DRAW|SHAREHOLDER DIST/i, "owner_withdrawal"],
  [/RECOVERY|COLLECTION|COLLECTIONS/i, "unclassified", "Possible funding position or debt collector. Review and classify."],
  [/SBA\s*EIDL|\bLOAN\s*(PAY|PMT|PYMT)/i, "loan_repayment", "Loan repayment. Confirm whether it counts as an existing obligation."],
  [/\bIRS\b|USATAXPYMT|DEPT.*(REV|TAX|EMPL)|\bTAX\b/i, "taxes"],
  [/PAYROLL|GUSTO|\bADP\b|PAYCHEX/i, "payroll"],
  [/\bRENT\b|LEASE PMT|LANDLORD|PROPERTY MGMT/i, "rent"],
  [/ELECTRIC|\bGAS CO\b|WATER (BILL|DEPT)|COMCAST|VERIZON|AT&T|UTILIT|DUKE ENERGY|SPECTRUM|XFINITY/i, "utilities"],
  [/MONTHLY (SERVICE|MAINTENANCE) FEE|ANALYSIS (CHARGE|FEE)|WIRE FEE|WIRE TRANSFER FEE|TRANSFER FEE|SERVICE CHARGE|BANK FEE/i, "bank_fees"],
  [/INSUR|\bERIE\b|GEICO|PROGRESSIVE|STATE FARM/i, "insurance"],
  [/CAPITAL ONE|CITI (AUTOPAY|CARD)|CHASE CREDIT|WF CREDIT|AMEX|AMERICAN EXPRESS|DISCOVER|COMMERCE BANK|CREDIT ?CARD|CARDMEMBER/i, "credit_card"],
  [/(SHIFT4|SQUARE|TOAST|CLOVER|STRIPE|MERCHANT|HEARTLAND|WORLDPAY).*(FEE|SHIFT4|DISC)|PROCESSING FEE/i, "processor_fees"],
  [/TRANSFER|\bXFER\b|\bTFR\b/i, "transfer"],
  [/GROCER|SAMS CLUB|SYSCO|US FOODS|\bPFG\b|FINTECH|DISTRIB|SUPPLY|BEVERAGE/i, "supplier"],
];
const CREDIT_RULES: [RegExp, CategoryKey, string?][] = [
  [/PAYMENTECH/i, "true_revenue"], // Chase prints card settlements as "Book Transfer"
  [/HIGHLAND ?HILL|DIAMOND ADVANCE/i, "mca_funding", "Money from a funder. Excluded from revenue."],
  [/WIRE (TRANSFER )?(FROM|IN)\b|INCOMING WIRE|\bWIRE IN\b/i, "true_revenue", "Incoming wire. Counted as revenue like B2 does; confirm it is business income."],
  [/TRANSFER|\bXFER\b|\bTFR\b/i, "transfer", "Transfer in. Confirm it is not revenue."],
  [/OWNER (DEPOSIT|CONTRIB)|CAPITAL CONTRIB|MEMBER CONTRIB/i, "owner_contribution", "Owner contribution. Not business revenue."],
  [/MERCHANT CASH|\bMCA\b|ADVANCE FUNDING/i, "mca_funding", "Possible merchant cash advance funding. Excluded from revenue until confirmed."],
  [/RETURNED|\bRTN\b|REVERSAL|REFUND/i, "returned_payment", "Returned or reversed payment. Excluded from revenue."],
  [/\bLOAN\b|ADVANCE|FUNDING|CAPITAL|LENDING|\bSBA\b/i, "loan_proceeds", "Possible loan or advance proceeds. Excluded from revenue until confirmed."],
  [/SHIFT4|SQUARE|TOAST|CLOVER|STRIPE|MERCHANT|HEARTLAND|WORLDPAY|PYMT PROC|BANKCARD|DOORDASH|UBER|GRUBHUB/i, "true_revenue"],
  [/^(MOBILE |REMOTE |REGULAR |BRANCH |ATM |COUNTER )?DEPOSIT\b|CHECK DEPOSIT|DEPOSIT TO (CHECKING|SAVINGS)/i, "check_deposit", "Check/cash deposit, not a card settlement. Confirm it is business revenue."],
];

/** Money the business sends to or receives from itself, e.g. "Zelle payment from ACME GLASS". */
function isOwnMoney(description: string, ownName: string) {
  const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const name = words(ownName).replace(/ (LLC|INC|CORP|CO|LTD)$/, "");
  return name.includes(" ") && new RegExp(`ZELLE PAYMENT (TO|FROM) ${name}\\b`).test(words(description));
}

export function suggest(description: string, amount: number, ownName = ""): Suggestion {
  if (isOwnMoney(description, ownName)) return { key: "transfer", reviewFlag: "Payment between the business and itself. Not revenue or expense." };
  const rules = amount > 0 ? CREDIT_RULES : DEBIT_RULES;
  for (const [re, key, note] of rules) if (re.test(description)) return { key, reviewFlag: note ?? "" };
  if (amount > 0) return { key: "unclassified", reviewFlag: "Unrecognised credit. Confirm whether it is business revenue." };
  return { key: "other_expense", reviewFlag: "" };
}

const BY_LABEL = new Map<string, CategoryKey>(CATEGORIES.map(([k, l]) => [l.toLowerCase(), k]));
/** Labels written by the previous HTML app / existing spreadsheet rows. */
const LEGACY: Record<string, CategoryKey> = {
  "check deposit": "check_deposit", "position payment": "funding_payment", "nsf/overdraft": "nsf", "excluded credit": "excluded_credit",
};

/**
 * Effective category of a stored transaction. Understands both the new labels and the legacy
 * ones ("Revenue - card settlement", "Expense", "Included") without rewriting stored data.
 */
export function effectiveCategory(t: Pick<Transaction, "classification" | "description" | "amount">): CategoryKey {
  const c = t.classification.trim().toLowerCase();
  const exact = BY_LABEL.get(c) ?? LEGACY[c];
  if (exact) return exact;
  const s = suggest(t.description, t.amount).key;
  if (c.startsWith("revenue") || c === "included") {
    if (c.includes("check")) return "check_deposit";
    // legacy "included" credits stay revenue
    return REVENUE_KEYS.includes(s) ? s : "true_revenue";
  }
  if (c === "expense") return s === "transfer" ? "other_expense" : s;
  return c === "" ? s : "unclassified";
}
export const isEdited = (t: Transaction) => t.classification !== t.original_classification;
export const labelOf = (t: Transaction) => LABEL[effectiveCategory(t)];
