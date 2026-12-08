import { lenderName, nameKey } from "./parse";
import type { DealStatus, Funded } from "./types";

export type SOffer = { lender: string; state: DealStatus; reason: string };
export type SDeal = { month: string; date: string; business: string; status: DealStatus; approved: number | null; requested: number | null; offers: SOffer[] };
export type SFunded = Pick<Funded, "month" | "date" | "business" | "lender" | "amount" | "counted" | "consolidation" | "product" | "renewal" | "commission">;

export const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `$${Math.round(n).toLocaleString("en-US")}`);
export const monthLabel = (m: string) => (m ? new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "—");
const sum = (a: (number | null)[]) => a.reduce<number>((t, n) => t + (n ?? 0), 0);
export const rate = (a: number, b: number) => (b ? (a / b) * 100 : null);

/** from/to are days ("" = no limit). A record with no day date is kept when its month falls inside the range. */
export const filterRange = <T extends { month: string; date: string }>(rows: T[], from: string, to: string) => rows.filter((r) => {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date.startsWith(r.month);
  return (!from || (day ? r.date >= from : r.month >= from.slice(0, 7))) && (!to || (day ? r.date <= to : r.month <= to.slice(0, 7)));
});

const RANK: DealStatus[] = ["Funded", "Approved", "Pending", "Declined", "Open"];
/** One merchant is one deal, however many lenders or months it appears in. It takes the furthest status it reached. */
export function uniqueDeals(deals: SDeal[]): SDeal[] {
  const m = new Map<string, SDeal>();
  for (const d of [...deals].sort((a, b) => a.month.localeCompare(b.month))) {
    const key = nameKey(d.business) || `${d.business}|${d.month}`, x = m.get(key);
    if (!x) { m.set(key, { ...d, offers: [...d.offers] }); continue; }
    x.status = RANK[Math.min(RANK.indexOf(x.status), RANK.indexOf(d.status))];
    x.approved = Math.max(x.approved ?? 0, d.approved ?? 0) || null; x.requested = d.requested ?? x.requested;
    x.month = d.month; x.date = d.date; x.offers.push(...d.offers);
  }
  return [...m.values()];
}

export function totals(deals: SDeal[], funded: SFunded[]) {
  const u = uniqueDeals(deals), fundedAmount = sum(funded.map((f) => f.counted));
  const approvedDeals = u.filter((d) => d.status === "Approved" || d.status === "Funded").length, fundedDeals = u.filter((d) => d.status === "Funded").length;
  return {
    fundedAmount, fundedCount: funded.length, average: funded.length ? fundedAmount / funded.length : null,
    approvedAmount: sum(u.map((d) => d.approved)), requestedAmount: sum(u.map((d) => d.requested)), requestedKnown: u.filter((d) => d.requested !== null).length,
    declined: u.filter((d) => d.status === "Declined").length, pending: u.filter((d) => d.status === "Pending").length,
    commissions: sum(funded.map((f) => f.commission)), commissionsKnown: funded.filter((f) => f.commission !== null).length,
    submissions: u.length, approvedDeals, fundedDeals, approvalRate: rate(approvedDeals, u.length), conversionRate: rate(fundedDeals, u.length),
  };
}

export function byMonth(deals: SDeal[], funded: SFunded[]) {
  const months = [...new Set([...deals, ...funded].map((r) => r.month))].filter(Boolean).sort();
  return months.map((month) => ({ month, ...totals(deals.filter((d) => d.month === month), funded.filter((f) => f.month === month)) }));
}

export function group<T>(rows: T[], key: (r: T) => string, value: (r: T) => number = () => 1) {
  const m = new Map<string, number>();
  for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) ?? 0) + value(r)); }
  return [...m.entries()].map(([label, v]) => ({ label, value: v })).sort((a, b) => b.value - a.value);
}

export function lenders(deals: SDeal[], funded: SFunded[]) {
  const m = new Map<string, { name: string; submitted: number; approved: number; declined: number; funded: number; amount: number; commission: number }>();
  const get = (raw: string) => { const k = lenderName(raw); let x = m.get(k); if (!x) m.set(k, (x = { name: k, submitted: 0, approved: 0, declined: 0, funded: 0, amount: 0, commission: 0 })); return x; };
  for (const d of deals) for (const o of d.offers) {
    if (!o.lender || o.lender.length > 40) continue; // long text in the lender column is a note, not a lender
    const x = get(o.lender); x.submitted++;
    if (o.state === "Approved" || o.state === "Funded") x.approved++;
    if (o.state === "Declined") x.declined++;
  }
  for (const f of funded) { if (!f.lender) continue; const x = get(f.lender); x.funded++; x.amount += f.counted; x.commission += f.commission ?? 0; }
  return [...m.values()].map((x) => ({ ...x, average: x.funded ? x.amount / x.funded : null })).sort((a, b) => b.amount - a.amount || b.submitted - a.submitted);
}

const REASONS: [string, RegExp][] = [
  ["Default / DataMerch", /default|datamerch|collect|charge.?off|judg|lien/i], ["Credit score", /fico|credit (score|requirement|profile)|bad credit|low credit|trade ?lines?/i],
  ["Low or falling revenue", /revenue|deposit|\brev\b|sales|volume/i], ["Balances / negative days", /balance|negative|nsf|overdraft/i],
  ["Existing positions / debt", /position|stack|leverag|no room|too many|advances|afford|capacity/i], ["Industry not accepted", /industry|restricted|construction|trucking|prohibited/i],
  ["Time in business", /time in business|\btib\b|too new|start.?up/i], ["State / location", /state|location|territory/i], ["Already submitted elsewhere", /another (iso|partner|broker)|exclusiv|already (sent|submitted)|duplicate/i],
  ["Documents missing", /stip|document|statement|missing|did not provide|not provided/i],
];
export const reasonGroup = (text: string) => REASONS.find(([, re]) => re.test(text))?.[0] ?? (text.replace(/^\s*declined?\s*[\d/.-]*\s*[-—:]*\s*/i, "").trim() ? "Other" : "No reason written");
