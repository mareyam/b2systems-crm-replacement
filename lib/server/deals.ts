import type { DataStore } from "@/lib/data/store";
import * as R from "@/lib/google-sheets/records";
import { reconcile } from "@/lib/reconciliation/reconcile";
import { detectFunding } from "@/lib/funding/detect";
import { underwrite } from "@/lib/underwriting/metrics";
import { detectRisks } from "@/lib/risk-analysis/risks";
import { parseAmount } from "@/lib/outreach/template";
import { matchFunder, type FunderRow } from "@/lib/funders/match";
import { referenceData } from "./reference";
import { matchLender } from "@/lib/lender-matching/match";
import type { ExtractionReview, FundingPosition, RiskFlag } from "@/types";
import { scopeDeal } from "@/lib/data/integrity";
import { audit } from "./audit";
import { requireSchema } from "@/lib/data/ready";
import { AppError, notFound } from "./errors";
import { randomId, stableId } from "@/lib/ids";

/** Loads a deal and computes every derived result live from current transactions. */
export async function loadDeal(repo: DataStore, dealId: string) {
  const ref = await referenceData(repo);
  const [deals, merchants, accounts, statements, txs, checks, positions, flags, , jobs, balances, reviews] = await repo.listMany(
    ["Deals", "Merchants", "Accounts", "Statements", "Transactions", "Statement_Checks", "Funding_Positions", "Risk_Flags", "Lenders", "Jobs", "Daily_Balances", "Extraction_Reviews"]);
  const deal = deals.map(R.toDeal).find((d) => d.deal_id === dealId);
  if (!deal) throw notFound("Deal");
  const merchant = merchants.map(R.toMerchant).find((m) => m.merchant_id === deal.merchant_id);
  if (!merchant) throw notFound("Merchant");
  const mine = <T extends { deal_id: string; merchant_id?: string }>(l: T[]) => l.filter((x) => x.deal_id === dealId && (!x.merchant_id || x.merchant_id === merchant.merchant_id));
  const scope = scopeDeal(deals.find((d) => d.deal_id === dealId)!, { statements, transactions: txs, accounts });
  const st = scope.statements.map(R.toStatement).sort((a, b) => b.period_end.localeCompare(a.period_end));
  const transactions = scope.transactions.map(R.toTransaction);
  const own = new Set(st.map((s) => s.statement_id));
  const theirs = (r: Record<string, string>) => own.has(r.statement_id) && (!r.merchant_id || r.merchant_id === merchant.merchant_id);
  const ck = R.joinChecks(checks.filter(theirs), balances.filter(theirs));

  // stored review decisions win over fresh detection; detection supplies new numbers
  const saved = mine(positions.map(R.toPosition));
  const detected = detectFunding(dealId, transactions);
  const merged: (FundingPosition & { saved: boolean })[] = detected.map((found) => {
    const d = { ...found, merchant_id: merchant.merchant_id };
    const s = saved.find((p) => p.position_id === d.position_id);
    return s ? { ...d, verification_status: ["unverified", "suspected"].includes(s.verification_status) ? d.verification_status : s.verification_status, verified_by: s.verified_by, verified_at: s.verified_at, notes: s.notes || d.notes, created_at: s.created_at, saved: true } : { ...d, saved: false };
  });
  for (const s of saved) if (!merged.some((m) => m.position_id === s.position_id) && !["unverified", "suspected"].includes(s.verification_status)) merged.push({ ...s, saved: true });

  const data = { statements: st, transactions, checks: ck, positions: merged };
  const u = underwrite(data);
  const recon = st.map((s) => ({ statement: s, result: reconcile(s, transactions.filter((t) => t.statement_id === s.statement_id), ck.find((c) => c.statement_id === s.statement_id)), checks: ck.find((c) => c.statement_id === s.statement_id) }));
  const savedFlags = mine(flags.map(R.toFlag));
  const risks: (RiskFlag & { saved: boolean })[] = detectRisks(dealId, data, u).map((found) => {
    const f = { ...found, merchant_id: merchant.merchant_id };
    const s = savedFlags.find((x) => x.flag_id === f.flag_id);
    return s ? { ...f, review_status: s.review_status === "no longer triggered" ? "open" : s.review_status, reviewed_by: s.reviewed_by, reviewed_at: s.reviewed_at, created_at: s.created_at, saved: true } : { ...f, saved: false };
  });
  const active = merged.filter((p) => p.verification_status !== "rejected");
  const matches = ref.lenders.map((l) => matchLender(l, merchant, u, active.filter((p) => p.verification_status === "confirmed").length, active.filter((p) => ["unverified", "suspected"].includes(p.verification_status)).length, recon.every((r) => r.result.status === "PASS")));
  const funderMatches = ref.funders.map((f) => matchFunder(f as unknown as FunderRow, merchant, parseAmount(deal.requested_amount ?? "")));
  return { funderMatches, issues: scope.issues, reviews: mine(reviews.map((r) => r as unknown as ExtractionReview)), deal, merchant, accounts: scope.accounts.map(R.toAccount), statements: st, transactions, recon, positions: merged, underwriting: u, risks, savedFlags, matches, jobs: mine(jobs.map((j) => j as typeof j & { deal_id: string })) };
}

/** Persists the derived results. Deterministic IDs make this safe to repeat. */
export async function saveAnalysis(repo: DataStore, dealId: string, actor: string) {
  await requireSchema(repo);
  const d = await loadDeal(repo, dealId);
  if (d.issues.length) throw new AppError(`Analysis not saved: records for this deal have conflicting IDs. ${d.issues.slice(0, 3).join(". ")}`, 409);
  const now = new Date().toISOString(), merchant_id = d.merchant.merchant_id;
  await repo.upsert("Reconciliation", d.recon.map(({ statement: s, result: r }) => ({
    merchant_id,
    recon_id: `REC-${s.statement_id}`, statement_id: s.statement_id, opening_balance: s.opening_balance, total_credits: r.totalCredits, total_debits: r.totalDebits,
    calculated_closing: r.calculatedClosing, statement_closing: s.closing_balance, difference: r.difference, net_change: r.netChange,
    tx_count_extracted: r.txCount, tx_count_pdf_summary: r.expectedCount,
    // keep the previously recorded daily match when no daily table is available to recompute it
    ...(r.days.length ? { daily_balance_days_matched: r.daysMatched } : {}), status: r.status, checked_at: now,
  })));
  await repo.upsert("Funding_Positions", d.positions.map(({ saved: _s, ...p }) => p), ["verification_status", "verified_by", "verified_at", "notes", "created_at"]);
  await saveMetrics(repo, d, now);
  await repo.upsert("Risk_Flags", d.risks.map(({ saved: _s, ...f }) => f), ["reviewed_by", "reviewed_at", "created_at", "review_status"]);
  const live = new Set(d.risks.map((f) => f.flag_id));
  const reopened = d.savedFlags.filter((f) => live.has(f.flag_id) && f.review_status === "no longer triggered");
  const stale = d.savedFlags.filter((f) => !live.has(f.flag_id) && f.review_status !== "no longer triggered");
  await repo.update("Risk_Flags", [...stale.map((f) => ({ id: f.flag_id, set: { review_status: "no longer triggered" } })), ...reopened.map((f) => ({ id: f.flag_id, set: { review_status: "open" } }))]);
  const j = (a: string[]) => a.join("; ");
  await repo.upsert("Lender_Matches", d.matches.map((m) => ({ match_id: stableId("MAT", dealId, m.lender_id), merchant_id, deal_id: dealId, lender_id: m.lender_id, status: m.status, requirements_met: j(m.met), requirements_not_met: j(m.notMet), missing_information: j(m.missing), match_reasons: j(m.matchReasons), rejection_reasons: j(m.rejectionReasons), evaluated_at: now, review_status: "unreviewed" })), ["review_status"]);
  await audit(repo, actor, [{ merchant_id, entity_type: "deal", entity_id: dealId, action: "analysis saved", new_value: `${d.recon.length} reconciliations, ${d.positions.length} positions, ${d.risks.length} flags, ${d.matches.length} lender results` }]);
  return { reconciliations: d.recon.length, positions: d.positions.length, metrics: d.underwriting.metrics.length, risks: d.risks.length, matches: d.matches.length };
}

/** Appends a new calculation run per deal; an unchanged result is not stored twice. */
async function saveMetrics(repo: DataStore, d: Awaited<ReturnType<typeof loadDeal>>, now: string) {
  const u = d.underwriting, dealId = d.deal.deal_id, scope = u.months.join(",");
  const monthly = u.monthly.flatMap(({ month, ...values }) => Object.entries(values).map(([name, value]) => ({ name: `monthly_${name}`, month, value: value as number | null, method: `Total for statement month ${month}.`, ids: [] as string[] })));
  const rows = [...u.metrics.map((m) => ({ name: m.name, month: "", value: m.value, method: m.method, ids: m.source_tx_ids })), ...monthly]
    .map((m) => ({ ...m, value: m.value === null ? "unavailable" : String(m.value) }));
  const signature = (l: { name: string; month: string; value: string; scope: string }[]) => l.map((m) => [m.name, m.month, m.value, m.scope].join("|")).sort().join("\n");
  const saved = await repo.find("Underwriting_Metrics", { deal_id: dealId });
  const latest = saved.length ? saved[saved.length - 1].run_id : "";
  const previous = saved.filter((r) => r.run_id === latest).map((r) => ({ name: r.metric_name, month: r.period_month, value: r.value, scope: r.statement_scope }));
  if (saved.length && signature(previous) === signature(rows.map((m) => ({ ...m, scope })))) return;
  const run_id = randomId("RUN");
  await repo.create("Underwriting_Metrics", rows.map((m) => ({ metric_id: stableId("MET", run_id, m.name, m.month), merchant_id: d.merchant.merchant_id, deal_id: dealId, run_id, period_month: m.month, statement_scope: scope, metric_name: m.name, value: m.value, method: m.method, source_tx_ids: m.ids, calculated_at: now })));
}
