import type { FundingPosition, Transaction } from "@/types";
import { effectiveCategory } from "@/lib/transactions/classify";
import { r2, sum } from "@/lib/money";
import { stableId } from "@/lib/ids";

const FUNDER = /CAPITAL|FUNDING|FUNDER|ADVANCE|MERCHANT CASH|\bMCA\b|LENDING|LENDER|ONDECK|KABBAGE|CREDIBLY|FORWARD ?FIN|RAPID FIN|FUNDBOX|\bLOAN\b|SBA/i;
const COLLECTOR = /RECOVERY|COLLECTION/i;
/** Ordinary recurring bills are never proposed as funding positions. */
const ORDINARY = new Set(["supplier", "payroll", "taxes", "insurance", "processor_fees", "credit_card", "nsf", "overdraft", "transfer"]);

export const payeeKey = (d: string) => d.toUpperCase().replace(/\d{3,}|[#*]\S*/g, " ").replace(/\s+/g, " ").trim();
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const PER_MONTH: Record<string, number> = { daily: 21, weekly: 52 / 12, biweekly: 26 / 12, monthly: 1 };

function frequencyOf(dates: string[]) {
  const gaps = dates.slice(1).map((d, i) => (Date.parse(d) - Date.parse(dates[i])) / 864e5).filter((g) => g > 0);
  if (!gaps.length) return { freq: "irregular", regularity: 0 };
  const m = median(gaps);
  const freq = m <= 2 ? "daily" : m >= 5 && m <= 9 ? "weekly" : m >= 12 && m <= 17 ? "biweekly" : m >= 26 && m <= 35 ? "monthly" : "irregular";
  const tol = freq === "daily" ? 2 : freq === "monthly" ? 5 : 2;
  return { freq, regularity: gaps.filter((g) => Math.abs(g - m) <= tol).length / gaps.length };
}

export interface Recurring { payee: string; direction: "credit" | "debit"; txs: Transaction[]; amount: number; frequency: string; regularity: number; consistency: number }

export function recurringGroups(txs: Transaction[]): Recurring[] {
  const g = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.check_number) continue;
    const k = `${t.direction}|${payeeKey(t.description)}`;
    g.set(k, [...(g.get(k) ?? []), t]);
  }
  return [...g.entries()].filter(([, v]) => v.length >= 2).map(([k, v]) => {
    const list = [...v].sort((a, b) => a.date.localeCompare(b.date));
    const amounts = list.map((t) => Math.abs(t.amount)); const amount = r2(median(amounts));
    const consistency = amounts.filter((a) => Math.abs(a - amount) <= amount * 0.05).length / amounts.length;
    const f = frequencyOf(list.map((t) => t.date));
    return { payee: k.split("|")[1], direction: list[0].direction, txs: list, amount, frequency: f.freq, regularity: f.regularity, consistency };
  });
}

export function detectFunding(dealId: string, txs: Transaction[], now = new Date().toISOString()): FundingPosition[] {
  const out: FundingPosition[] = [];
  for (const g of recurringGroups(txs.filter((t) => t.amount < 0))) {
    const cats = g.txs.map(effectiveCategory);
    const marked = cats.some((c) => c === "funding_payment" || c === "loan_repayment");
    if (!marked && cats.every((c) => ORDINARY.has(c))) continue;
    const funder = FUNDER.test(g.payee), collector = COLLECTOR.test(g.payee);
    const regular = g.frequency !== "irregular" && g.regularity >= 0.6 && g.consistency >= 0.8;
    // a name signal or a manual classification is required, or a strict daily/weekly fixed ACH
    const fixedAch = regular && g.txs.length >= 4 && (g.frequency === "daily" || g.frequency === "weekly");
    if (!(marked || funder || collector || fixedAch)) continue;
    const score = (marked ? 2 : 0) + (funder ? 1 : 0) + (regular ? 1 : 0) + (g.txs.length >= 4 ? 1 : 0);
    const confidence: FundingPosition["confidence"] = collector && !marked ? "low" : score >= 4 || (funder && regular && g.txs.length >= 4) ? "high" : score >= 2 ? "medium" : "low";
    const frequency = g.txs.length < 2 ? "irregular" : g.frequency;
    const months = new Set(g.txs.map((t) => t.date.slice(0, 7))).size;
    const monthly = frequency in PER_MONTH ? r2(g.amount * PER_MONTH[frequency]) : r2(sum(g.txs.map((t) => -t.amount)) / months);
    out.push({
      position_id: stableId("POS", dealId, g.payee), deal_id: dealId, funder_name: g.payee,
      payment_amount: g.amount, frequency, est_monthly_repayment: monthly,
      first_payment_date: g.txs[0].date, last_payment_date: g.txs[g.txs.length - 1].date, payment_count: g.txs.length,
      confidence, verification_status: confidence === "low" ? "unverified" : "suspected", verified_by: "", verified_at: "",
      supporting_tx_ids: g.txs.map((t) => t.tx_id),
      notes: collector ? "Name suggests a collector; may or may not be a funding position." : fixedAch && !funder && !marked ? "Fixed recurring ACH with no lender name signal." : "",
      created_at: now,
    });
  }
  return out;
}
