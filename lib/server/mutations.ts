import type { Repository } from "@/lib/google-sheets/repository";
import { toTransaction } from "@/lib/google-sheets/records";
import { LABEL, allowedFor, type CategoryKey } from "@/lib/transactions/categories";
import { effectiveCategory, suggest } from "@/lib/transactions/classify";
import { randomId } from "@/lib/ids";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";
import { loadDeal } from "./deals";

/** category=null restores the original classification. */
export async function reclassify(repo: Repository, input: { items: { txId: string; expected: string }[]; category: CategoryKey | null; reason: string; actor: string }) {
  const wanted = new Map(input.items.map((i) => [i.txId, i.expected]));
  const rows = (await repo.list("Transactions")).filter((r) => wanted.has(r.tx_id)).map(toTransaction);
  if (rows.length !== wanted.size) throw notFound("One or more transactions");
  const now = new Date().toISOString();
  const changes = rows.map((t) => {
    if (input.category && !allowedFor(t.amount).includes(input.category)) throw new AppError(`"${LABEL[input.category]}" is not valid for a ${t.direction}`);
    return { t, next: input.category ? LABEL[input.category] : t.original_classification };
  }).filter((c) => c.next !== c.t.classification);
  await repo.update("Transactions", changes.map(({ t, next }) => ({ id: t.tx_id, set: { classification: next, updated_at: now }, expect: { classification: wanted.get(t.tx_id)! } })));
  await repo.create("Classification_Log", changes.map(({ t, next }) => ({ log_id: randomId("LOG"), tx_id: t.tx_id, statement_id: t.statement_id, original_classification: t.original_classification, updated_classification: next, reason: input.reason, changed_by: input.actor, changed_at: now, source: input.category ? "manual" : "reset", notes: `previous: ${t.classification}` })));
  await audit(repo, input.actor, changes.map(({ t, next }) => ({ entity_type: "transaction", entity_id: t.tx_id, action: "classification changed", old_value: t.classification, new_value: next })));
  return { changed: changes.length };
}
export const suggestionFor = (description: string, amount: number) => LABEL[suggest(description, amount).key];
export { effectiveCategory };

export async function reviewPosition(repo: Repository, dealId: string, positionId: string, status: "unverified" | "confirmed" | "rejected", actor: string) {
  const p = (await loadDeal(repo, dealId)).positions.find((x) => x.position_id === positionId);
  if (!p) throw notFound("Funding position");
  const { saved: _s, ...record } = p;
  await repo.upsert("Funding_Positions", [{ ...record, verification_status: status, verified_by: actor, verified_at: new Date().toISOString() }], ["created_at"]);
  await audit(repo, actor, [{ entity_type: "funding_position", entity_id: positionId, action: "verification", old_value: p.verification_status, new_value: status }]);
}
export async function reviewRisk(repo: Repository, dealId: string, flagId: string, status: string, actor: string) {
  const f = (await loadDeal(repo, dealId)).risks.find((x) => x.flag_id === flagId);
  if (!f) throw notFound("Risk flag");
  const { saved: _s, ...record } = f;
  await repo.upsert("Risk_Flags", [{ ...record, review_status: status, reviewed_by: actor, reviewed_at: new Date().toISOString() }], ["created_at"]);
  await audit(repo, actor, [{ entity_type: "risk_flag", entity_id: flagId, action: "review", old_value: f.review_status, new_value: status }]);
}
