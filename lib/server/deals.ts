import type { Repository } from "@/lib/google-sheets/repository";
import * as R from "@/lib/google-sheets/records";
import { reconcile } from "@/lib/reconciliation/reconcile";
import { detectFunding } from "@/lib/funding/detect";
import { underwrite } from "@/lib/underwriting/metrics";
import { detectRisks } from "@/lib/risk-analysis/risks";
import { matchLender } from "@/lib/lender-matching/match";
import type { FundingPosition, RiskFlag } from "@/types";
import { audit } from "./audit";
import { notFound } from "./errors";
import { stableId } from "@/lib/ids";

/** Loads a deal and computes every derived result live from current transactions. */
export async function loadDeal(repo: Repository, dealId: string) {
  const [deals, merchants, accounts, statements, txs, checks, positions, flags, lenders, jobs] = await repo.listMany(
    ["Deals", "Merchants", "Accounts", "Statements", "Transactions", "Statement_Checks", "Funding_Positions", "Risk_Flags", "Lenders", "Jobs"]);
  const deal = deals.map(R.toDeal).find((d) => d.deal_id === dealId);
  if (!deal) throw notFound("Deal");
  const merchant = merchants.map(R.toMerchant).find((m) => m.merchant_id === deal.merchant_id);
  if (!merchant) throw notFound("Merchant");
  const mine = <T extends { deal_id: string }>(l: T[]) => l.filter((x) => x.deal_id === dealId);
  const st = mine(statements.map(R.toStatement)).sort((a, b) => b.period_end.localeCompare(a.period_end));
  const transactions = mine(txs.filter((r) => r.deal_id === dealId).map(R.toTransaction));
  const ck = checks.map(R.toChecks).filter((c) => st.some((s) => s.statement_id === c.statement_id));

  // stored review decisions win over fresh detection; detection supplies new numbers
  const saved = mine(positions.map(R.toPosition));
  const detected = detectFunding(dealId, transactions);
  const merged: (FundingPosition & { saved: boolean })[] = detected.map((d) => {
    const s = saved.find((p) => p.position_id === d.position_id);
    return s ? { ...d, verification_status: s.verification_status, verified_by: s.verified_by, verified_at: s.verified_at, notes: s.notes || d.notes, created_at: s.created_at, saved: true } : { ...d, saved: false };
  });
  for (const s of saved) if (!merged.some((m) => m.position_id === s.position_id) && s.verification_status !== "unverified") merged.push({ ...s, saved: true });

  const data = { statements: st, transactions, checks: ck, positions: merged };
  const u = underwrite(data);
  const recon = st.map((s) => ({ statement: s, result: reconcile(s, transactions.filter((t) => t.statement_id === s.statement_id), ck.find((c) => c.statement_id === s.statement_id)), checks: ck.find((c) => c.statement_id === s.statement_id) }));
  const savedFlags = mine(flags.map(R.toFlag));
  const risks: (RiskFlag & { saved: boolean })[] = detectRisks(dealId, data, u).map((f) => {
    const s = savedFlags.find((x) => x.flag_id === f.flag_id);
    return s ? { ...f, review_status: s.review_status === "no longer triggered" ? "open" : s.review_status, reviewed_by: s.reviewed_by, reviewed_at: s.reviewed_at, created_at: s.created_at, saved: true } : { ...f, saved: false };
  });
  const active = merged.filter((p) => p.verification_status !== "rejected");
  const matches = lenders.map(R.toLender).map((l) => matchLender(l, merchant, u, active.filter((p) => p.verification_status === "confirmed").length, active.filter((p) => p.verification_status === "unverified").length, recon.every((r) => r.result.status === "PASS")));
  return { deal, merchant, accounts: accounts.map(R.toAccount).filter((a) => a.merchant_id === merchant.merchant_id), statements: st, transactions, recon, positions: merged, underwriting: u, risks, savedFlags, matches, jobs: mine(jobs.map((j) => j as typeof j & { deal_id: string })) };
}

/** Persists the derived results. Deterministic IDs make this safe to repeat. */
export async function saveAnalysis(repo: Repository, dealId: string, actor: string) {
  const d = await loadDeal(repo, dealId);
  const now = new Date().toISOString();
  await repo.upsert("Reconciliation", d.recon.map(({ statement: s, result: r }) => ({
    recon_id: `REC-${s.statement_id}`, statement_id: s.statement_id, opening_balance: s.opening_balance, total_credits: r.totalCredits, total_debits: r.totalDebits,
    calculated_closing: r.calculatedClosing, statement_closing: s.closing_balance, difference: r.difference, net_change: r.netChange,
    tx_count_extracted: r.txCount, tx_count_pdf_summary: r.expectedCount,
    // keep the previously recorded daily match when no daily table is available to recompute it
    ...(r.days.length ? { daily_balance_days_matched: r.daysMatched } : {}), status: r.status, checked_at: now,
  })));
  await repo.upsert("Funding_Positions", d.positions.map(({ saved: _s, ...p }) => p), ["verification_status", "verified_by", "verified_at", "notes", "created_at"]);
  const scope = d.underwriting.months.join(",");
  await repo.upsert("Underwriting_Metrics", d.underwriting.metrics.map((m) => ({ metric_id: stableId("MET", dealId, m.name), deal_id: dealId, statement_scope: scope, metric_name: m.name, value: m.value === null ? "unavailable" : String(m.value), method: m.method, source_tx_ids: m.source_tx_ids, calculated_at: now })));
  await repo.upsert("Risk_Flags", d.risks.map(({ saved: _s, ...f }) => f), ["reviewed_by", "reviewed_at", "created_at", "review_status"]);
  const live = new Set(d.risks.map((f) => f.flag_id));
  const reopened = d.savedFlags.filter((f) => live.has(f.flag_id) && f.review_status === "no longer triggered");
  const stale = d.savedFlags.filter((f) => !live.has(f.flag_id) && f.review_status !== "no longer triggered");
  await repo.update("Risk_Flags", [...stale.map((f) => ({ id: f.flag_id, set: { review_status: "no longer triggered" } })), ...reopened.map((f) => ({ id: f.flag_id, set: { review_status: "open" } }))]);
  const j = (a: string[]) => a.join("; ");
  await repo.upsert("Lender_Matches", d.matches.map((m) => ({ match_id: stableId("MAT", dealId, m.lender_id), deal_id: dealId, lender_id: m.lender_id, status: m.status, requirements_met: j(m.met), requirements_not_met: j(m.notMet), missing_information: j(m.missing), match_reasons: j(m.matchReasons), rejection_reasons: j(m.rejectionReasons), evaluated_at: now, review_status: "unreviewed" })), ["review_status"]);
  await audit(repo, actor, [{ entity_type: "deal", entity_id: dealId, action: "analysis saved", new_value: `${d.recon.length} reconciliations, ${d.positions.length} positions, ${d.risks.length} flags, ${d.matches.length} lender results` }]);
  return { reconciliations: d.recon.length, positions: d.positions.length, metrics: d.underwriting.metrics.length, risks: d.risks.length, matches: d.matches.length };
}
