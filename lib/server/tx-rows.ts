import type { loadDeal } from "./deals";
import { fmt, fmtDate } from "@/lib/money";
import { effectiveCategory, labelOf } from "@/lib/transactions/classify";

type Deal = Awaited<ReturnType<typeof loadDeal>>;
/** Plain, serialisable row for the transaction list (the browser asks for more rows 50 at a time). */
export interface TxRow {
  id: string; description: string; bank: string; last4: string; date: string; credit: boolean; amount: string; label: string; balanceAfter: string;
  classification: string; assigned: boolean; zero: boolean; flag: string; statementId: string; statementLabel: string;
}
const month = (iso: string) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "—");

export function buildTxRows(d: Deal, o: { stmt?: string; q?: string; ty?: string; offset?: number; limit?: number }) {
  const q = (o.q ?? "").trim().toLowerCase();
  const all = d.transactions.filter((t) => (!o.stmt || t.statement_id === o.stmt) && (!o.ty || (o.ty === "credit" ? t.amount > 0 : t.amount < 0)) && (!q || `${t.description} ${Math.abs(t.amount)}`.toLowerCase().includes(q)))
    .sort((x, y) => y.date.localeCompare(x.date));
  const acc = new Map(d.accounts.map((a) => [a.account_id, a])), st = new Map(d.statements.map((s) => [s.statement_id, s]));
  const rows: TxRow[] = all.slice(o.offset ?? 0, (o.offset ?? 0) + (o.limit ?? 50)).map((t) => {
    const a = acc.get(t.account_id), s = st.get(t.statement_id), bank = a?.bank_name || "Unknown";
    return { id: t.tx_id, description: t.description, bank, last4: String(a?.account_last4 ?? "").padStart(4, "0"), date: fmtDate(t.date), credit: t.amount === 0 ? t.direction === "credit" : t.amount > 0, zero: t.amount === 0, amount: t.amount === 0 ? "$0.00" : `${t.amount > 0 ? "+" : "−"}${fmt(Math.abs(t.amount))}`, label: labelOf(t),
      balanceAfter: t.running_balance === null || t.running_balance === undefined ? "N/A" : fmt(t.running_balance), classification: t.classification, assigned: effectiveCategory(t) === "funding_payment",
      flag: (t.review_flag ?? "").replace(/^REVIEW:\s*/, ""), statementId: t.statement_id, statementLabel: `${bank} · ${month(s?.period_end ?? "")}` };
  });
  return { rows, total: all.length };
}
