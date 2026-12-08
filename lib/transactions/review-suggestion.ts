import type { CategoryKey } from "./categories";

export interface Hint { key: CategoryKey; why: string }
/** The payer or payee, without reference numbers, so repeat payments from one company are recognised. */
export const payerOf = (d: string) => (/CO NAME:\s*(.+?)(\s+ORIG ID|$)/i.exec(d)?.[1] ?? d.replace(/\b\S*\d\S*\b/g, "")).replace(/\s+/g, " ").trim().toUpperCase();

/** A pre-selected answer for a transaction awaiting review. It is only a suggestion: nothing counts until a person saves it. */
export function reviewSuggestion(description: string, amount: number, timesFromPayer: number): Hint {
  const d = description.toUpperCase(), lender = /\bLOAN\b|ADVANCE|FUNDING|CAPITA|LENDING|\bSBA\b/.test(d);
  if (/TRANSFER|\bXFER\b|\bTFR\b/.test(d) && !/WIRE/.test(d)) return { key: "transfer", why: "the line says transfer" };
  if (amount > 0) {
    if (lender && timesFromPayer >= 4) return { key: "true_revenue", why: `this payer paid ${timesFromPayer} times, which looks like sales money, but the name could also mean a lender` };
    if (lender) return { key: "loan_proceeds", why: "the name looks like a lender" };
    return { key: "true_revenue", why: /DEPOSIT/.test(d) ? "a deposit into the business account" : "a payment from someone else" };
  }
  if (lender || /RECOVERY|COLLECTION/.test(d)) return { key: "loan_repayment", why: "the name looks like a lender or collector" };
  return { key: "other_expense", why: "money paid out" };
}
