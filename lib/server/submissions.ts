import type { DataStore } from "@/lib/data/store";
import { amount, summarise, unique } from "@/lib/submissions/model";
import { loadDeal } from "./deals";

/** One deal's money figures, taken from the same calculation the deal page shows. */
export async function financials(repo: DataStore, dealId: string) {
  const d = await loadDeal(repo, dealId).catch(() => null);
  if (!d) return null;
  const get = (n: string) => (d.statements.length ? d.underwriting.get(n) : null);
  return { revenue: get("true_monthly_revenue"), deposits: get("avg_monthly_deposits"), expenses: get("monthly_expenses"), balance: get("average_daily_balance"), obligations: get("monthly_debt_obligations"), nsf: get("nsf_count"), negativeDays: get("negative_balance_days"),
    monthly: d.underwriting.monthly, positions: d.positions.filter((p) => p.verification_status !== "rejected"), risks: d.risks.filter((r) => r.review_status !== "no longer triggered") };
}

export async function board(repo: DataStore) {
  const [deals, merchants, subs, events, emails] = await repo.listMany(["Deals", "Merchants", "Lender_Submissions", "Submission_Events", "Emails"]);
  const statements = await repo.list("Statements");
  const rows = [];
  for (const deal of deals) {
    const merchant = merchants.find((m) => m.merchant_id === deal.merchant_id);
    const money = await financials(repo, deal.deal_id);
    const own = [...new Map(subs.filter((s) => s.deal_id === deal.deal_id).map((s) => [s.submission_id, s])).values()];
    const info = { dba: merchant?.trade_name ?? "", owner: merchant?.owner ?? "", email: merchant?.email ?? "", phone: merchant?.phone ?? "", address: [merchant?.address, merchant?.city, merchant?.state, merchant?.zip].filter(Boolean).join(", "),
      industry: merchant?.industry ?? "", months: merchant?.time_in_business_months ?? "", credit: merchant?.credit_score ?? "", requested: deal.requested_amount ?? "", use: deal.use_of_funds ?? "", source: deal.source_ref ?? "",
      files: [...new Map(statements.filter((s) => s.deal_id === deal.deal_id).map((s) => [s.statement_id, { name: s.pdf_filename, link: s.drive_link }])).values()] };
    const base = { deal_id: deal.deal_id, merchant: merchant?.legal_name || deal.deal_id, revenue: money?.revenue ?? null, info };
    if (!own.length) rows.push({ ...base, submission_id: "", funder: "", date: (deal.created_at ?? "").slice(0, 10), last: "", note: "", sum: null });
    for (const s of own) rows.push({ ...base, submission_id: s.submission_id, funder: s.lender_name, date: (s.email_sent_date || s.submission_date || s.created_at || "").slice(0, 10),
      last: emails.filter((e) => e.submission_id === s.submission_id).map((e) => e.email_date).sort().pop() ?? "", sum: summarise(s, events),
      note: unique(events).filter((e) => e.submission_id === s.submission_id && e.note && e.review_status !== "rejected" && e.review_status !== "needs review").sort((a, b) => a.event_date.localeCompare(b.event_date)).pop()?.note ?? "" });
  }
  return { rows: rows.sort((a, b) => b.date.localeCompare(a.date)), events: unique(events) };
}
export type BoardRow = Awaited<ReturnType<typeof board>>["rows"][number];

export function stats(rows: BoardRow[]) {
  const sent = rows.filter((r) => r.sum && r.sum.status !== "Not sent"), count = (f: (r: BoardRow) => boolean) => sent.filter(f).length;
  const total = (f: (r: BoardRow) => number) => sent.reduce((a, r) => a + f(r), 0);
  const approved = count((r) => r.sum!.approved), declined = count((r) => r.sum!.declined), funded = count((r) => r.sum!.funded);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const group = (key: (r: BoardRow) => string) => [...new Set(sent.map(key).filter(Boolean))].map((k) => { const l = sent.filter((r) => key(r) === k); return { key: k, sent: l.length, approved: l.filter((r) => r.sum!.approved).length, declined: l.filter((r) => r.sum!.declined).length, funded: l.reduce((a, r) => a + (r.sum!.funded ? amount(r.sum!.values.funded_amount) : 0), 0) }; });
  return {
    deals: new Set(rows.map((r) => r.deal_id)).size, submissions: sent.length, pending: count((r) => r.sum!.pending), approved, declined,
    approvedAmount: total((r) => (r.sum!.approved ? amount(r.sum!.values.offer_amount) : 0)), fundedAmount: total((r) => (r.sum!.funded ? amount(r.sum!.values.funded_amount) : 0)),
    revenue: [...new Map(rows.map((r) => [r.deal_id, r.revenue ?? 0])).values()].reduce((a, b) => a + b, 0),
    conversion: pct(funded, sent.length), approvalRate: pct(approved, approved + declined),
    lenders: group((r) => r.funder).sort((a, b) => b.sent - a.sent), months: group((r) => r.date.slice(0, 7)).sort((a, b) => b.key.localeCompare(a.key)),
  };
}
