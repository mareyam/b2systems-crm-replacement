import type { DataStore } from "@/lib/data/store";
import { toTransaction } from "@/lib/google-sheets/records";
import { LABEL, allowedFor, type CategoryKey } from "@/lib/transactions/categories";
import { effectiveCategory, suggest } from "@/lib/transactions/classify";
import { randomId } from "@/lib/ids";
import { audit } from "./audit";
import { requireSchema } from "@/lib/data/ready";
import { AppError, notFound } from "./errors";
import { loadDeal } from "./deals";
import type { Row } from "@/types";
import type { TabName } from "@/lib/google-sheets/schema";

/** category=null restores the original classification. */
export async function reclassify(repo: DataStore, input: { items: { txId: string; expected: string }[]; category: CategoryKey | null; reason: string; actor: string }) {
  await requireSchema(repo);
  const wanted = new Map(input.items.map((i) => [i.txId, i.expected]));
  const rows = (await repo.list("Transactions")).filter((r) => wanted.has(r.tx_id)).map(toTransaction);
  if (rows.length !== wanted.size) throw notFound("One or more transactions");
  const deals = new Map((await repo.list("Deals")).map((d) => [d.deal_id, d.merchant_id]));
  const merchantOf = (t: (typeof rows)[number]) => {
    const id = deals.get(t.deal_id);
    if (!id || (t.merchant_id && t.merchant_id !== id)) throw new AppError(`Transaction ${t.tx_id} has conflicting merchant or deal IDs`, 409);
    return id;
  };
  rows.forEach(merchantOf);
  const now = new Date().toISOString();
  const changes = rows.map((t) => {
    if (input.category && !allowedFor(t.amount).includes(input.category)) throw new AppError(`"${LABEL[input.category]}" is not valid for a ${t.direction}`);
    return { t, next: input.category ? LABEL[input.category] : t.original_classification };
  }).filter((c) => c.next !== c.t.classification);
  await repo.update("Transactions", changes.map(({ t, next }) => ({ id: t.tx_id, set: { classification: next, updated_at: now }, expect: { classification: wanted.get(t.tx_id)! } })));
  await repo.create("Classification_Log", changes.map(({ t, next }) => ({ merchant_id: merchantOf(t), log_id: randomId("LOG"), tx_id: t.tx_id, statement_id: t.statement_id, original_classification: t.original_classification, updated_classification: next, reason: input.reason, changed_by: input.actor, changed_at: now, source: input.category ? "manual" : "reset", notes: `previous: ${t.classification}` })));
  await audit(repo, input.actor, changes.map(({ t, next }) => ({ merchant_id: merchantOf(t), entity_type: "transaction", entity_id: t.tx_id, action: "classification changed", old_value: t.classification, new_value: next })));
  return { changed: changes.length };
}
export const suggestionFor = (description: string, amount: number) => LABEL[suggest(description, amount).key];
export { effectiveCategory };

export async function reviewPosition(repo: DataStore, dealId: string, positionId: string, status: "unverified" | "suspected" | "confirmed" | "rejected", actor: string) {
  await requireSchema(repo);
  const p = (await loadDeal(repo, dealId)).positions.find((x) => x.position_id === positionId);
  if (!p) throw notFound("Funding position");
  const { saved: _s, ...record } = p;
  await repo.upsert("Funding_Positions", [{ ...record, verification_status: status, verified_by: actor, verified_at: new Date().toISOString() }], ["created_at"]);
  await audit(repo, actor, [{ merchant_id: p.merchant_id, entity_type: "funding_position", entity_id: positionId, action: "verification", old_value: p.verification_status, new_value: status }]);
}
export async function reviewRisk(repo: DataStore, dealId: string, flagId: string, status: string, actor: string) {
  await requireSchema(repo);
  const f = (await loadDeal(repo, dealId)).risks.find((x) => x.flag_id === flagId);
  if (!f) throw notFound("Risk flag");
  const { saved: _s, ...record } = f;
  await repo.upsert("Risk_Flags", [{ ...record, review_status: status, reviewed_by: actor, reviewed_at: new Date().toISOString() }], ["created_at"]);
  await audit(repo, actor, [{ merchant_id: f.merchant_id, entity_type: "risk_flag", entity_id: flagId, action: "review", old_value: f.review_status, new_value: status }]);
}

/**
 * Moves every statement of one deal into another deal, for example when an upload was interrupted and left a half-finished deal.
 * IDs of statements and transactions never change; only their deal, merchant and account links are updated.
 * The emptied deal is kept, marked "merged", and the target deal's saved analysis is recalculated. Nothing is deleted.
 */
export async function mergeDeals(repo: DataStore, sourceId: string, targetId: string, actor: string) {
  await requireSchema(repo);
  if (sourceId === targetId) throw new AppError("Choose a different deal to merge into.");
  const [source, target] = await Promise.all([repo.get("Deals", sourceId), repo.get("Deals", targetId)]);
  if (!source) throw notFound("Deal"); if (!target) throw notFound("Target deal");
  if (source.status === "merged") throw new AppError("This deal was already merged.", 409);
  if (target.status === "merged") throw new AppError("The target deal was itself merged. Pick the deal it was merged into.", 409);
  const stmts = await repo.find("Statements", { deal_id: sourceId });
  const [tgtStmts, accounts] = await Promise.all([repo.find("Statements", { deal_id: targetId }), repo.find("Accounts", { merchant_id: target.merchant_id })]);
  const srcAccounts = await repo.find("Accounts", { merchant_id: source.merchant_id });
  const month = (s: Row) => (s.period_end ?? "").slice(0, 7);
  const mapped = new Map<string, string>(); const moveAccounts: string[] = [];
  for (const sa of srcAccounts) {
    const same = accounts.find((a) => a.account_last4 === sa.account_last4);
    if (same) mapped.set(sa.account_id, same.account_id); else { mapped.set(sa.account_id, sa.account_id); moveAccounts.push(sa.account_id); }
  }
  for (const s of stmts) {
    const acc = mapped.get(s.account_id) ?? s.account_id;
    const clash = tgtStmts.find((t) => (mapped.get(t.account_id) ?? t.account_id) === acc && month(t) === month(s));
    if (clash) throw new AppError(`The target deal already has a statement for ${month(s)} on the same account (${clash.statement_id}). Nothing was moved.`, 409);
  }
  const ids = new Set(stmts.map((s) => s.statement_id));
  const list = (t: TabName) => repo.list(t);
  const [txs, bals, checks, recon, reviews, logs] = await Promise.all([list("Transactions"), list("Daily_Balances"), list("Statement_Checks"), list("Reconciliation"), list("Extraction_Reviews"), list("Classification_Log")]);
  const jobs = await repo.find("Jobs", { deal_id: sourceId });
  const inStmts = (rows: Row[]) => rows.filter((r) => r.statement_id && ids.has(r.statement_id));
  const acct = (id: string) => mapped.get(id) ?? id, M = target.merchant_id;
  await repo.update("Accounts", moveAccounts.map((id) => ({ id, set: { merchant_id: M } })));
  await repo.update("Statements", stmts.map((s) => ({ id: s.statement_id, set: { deal_id: targetId, merchant_id: M, account_id: acct(s.account_id) } })));
  await repo.update("Transactions", inStmts(txs).map((t) => ({ id: t.tx_id, set: { deal_id: targetId, merchant_id: M, account_id: acct(t.account_id) } })));
  await repo.update("Daily_Balances", inStmts(bals).map((b) => ({ id: b.balance_id, set: { merchant_id: M, account_id: acct(b.account_id) } })));
  await repo.update("Statement_Checks", inStmts(checks).map((c) => ({ id: c.statement_id, set: { merchant_id: M } })));
  await repo.update("Reconciliation", inStmts(recon).map((r) => ({ id: r.recon_id, set: { merchant_id: M } })));
  await repo.update("Extraction_Reviews", inStmts(reviews).map((r) => ({ id: r.review_id, set: { deal_id: targetId, merchant_id: M } })));
  await repo.update("Classification_Log", inStmts(logs).map((l) => ({ id: l.log_id, set: { merchant_id: M } })));
  await repo.update("Jobs", jobs.map((j) => ({ id: j.job_id, set: { deal_id: targetId, merchant_id: M } })));
  const now = new Date().toISOString();
  await repo.update("Deals", [{ id: sourceId, set: { status: "merged", source_ref: `Merged into ${targetId}`, updated_at: now } }]);
  await repo.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id: sourceId, merchant_id: source.merchant_id, old_status: source.status, new_status: "merged", changed_by: actor, changed_at: now, note: `Statements moved into ${targetId}` }]).catch(() => undefined);
  await audit(repo, actor, [{ merchant_id: M, entity_type: "deal", entity_id: targetId, action: "merged", old_value: sourceId, new_value: `${stmts.length} statement(s), ${inStmts(txs).length} transaction(s) moved from ${sourceId}` }]);
  const { saveAnalysis } = await import("./deals");
  await saveAnalysis(repo, targetId, actor);
  return { statements: stmts.length, transactions: inStmts(txs).length };
}
