import type { Transaction } from "@/types";
import { r2, sum } from "@/lib/money";

const KNOWN: [RegExp, string][] = [
  [/SHIFT\s?4|SHIFT\b/i, "SHIFT4"], [/SQUARE|\bSQ\s?\*/i, "SQUARE"], [/TOAST/i, "TOAST"], [/CLOVER|FISERV|FIRST DATA/i, "CLOVER"],
  [/STRIPE/i, "STRIPE"], [/HEARTLAND/i, "HEARTLAND"], [/WORLDPAY/i, "WORLDPAY"], [/DOORDASH/i, "DOORDASH"], [/UBER/i, "UBER EATS"], [/GRUBHUB/i, "GRUBHUB"],
];

/** One stable name per payer, so "SHIFT4 PYMT PROC" and "SHIFT PYMT PROC" count as the same processor. */
export function processorName(description: string): string {
  for (const [re, name] of KNOWN) if (re.test(description)) return name;
  return description.toUpperCase().replace(/\d{2,}|[#*]\S*/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "UNKNOWN";
}

export function revenueBySource(revenue: Transaction[]) {
  const total = sum(revenue.map((t) => t.amount));
  const g = new Map<string, Transaction[]>();
  for (const t of revenue) { const k = processorName(t.description); g.set(k, [...(g.get(k) ?? []), t]); }
  return [...g.entries()].map(([source, txs]) => ({ source, txs, amount: r2(sum(txs.map((t) => t.amount))), count: txs.length, share: total ? r2((sum(txs.map((t) => t.amount)) / total) * 100) : 0 })).sort((a, b) => b.amount - a.amount);
}
