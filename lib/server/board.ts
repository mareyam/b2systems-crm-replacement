import type { DataStore } from "@/lib/data/store";
import { audit } from "./audit";
import { randomId } from "@/lib/ids";
import { contractState, type ContractEvent } from "@/lib/deals/contract";
import { syncDealSubmissions } from "./ghl-submission";
import type { Row } from "@/types";

import { STAGE_NAMES, type Stage } from "@/lib/contracts-stages";
import { syncPipeline } from "./pipeline";

export type { Stage };
export const STAGES = Object.keys(STAGE_NAMES) as Stage[];
export interface Marks { sent: string; merchantSigned: string; funderSigned: string }
const STATUS: Record<Exclude<Stage, "funded" | "declined">, string> = { funder: "underwriting", replied: "underwriting", merchant: "request contract", done: "final & stips" };

const marksOf = (s: Row): Marks => ({
  sent: s.merchant_contract_status && s.merchant_contract_status !== "Not Sent" ? s.merchant_contract_sent_at || s.updated_at || "" : s.contract_sent_at ?? "",
  merchantSigned: s.merchant_contract_status === "Signed" ? s.merchant_contract_signed_at ?? "" : "",
  funderSigned: s.contract_status === "Signed" ? s.contract_signed_at ?? "" : "",
});

/** Writes one card's contract state to the submission, and keeps the deal (status and clicked steps) in step with it. */
async function save(repo: DataStore, sub: Row, m: Marks, stage: Stage | "", note: string, actor: string) {
  const now = new Date().toISOString();
  await repo.update("Lender_Submissions", [{ id: sub.submission_id, set: {
    merchant_contract_status: m.merchantSigned ? "Signed" : m.sent ? "Sent" : "Not Sent", merchant_contract_sent_at: m.sent, merchant_contract_signed_at: m.merchantSigned,
    contract_status: m.funderSigned ? "Signed" : "Not Sent", contract_sent_at: m.sent, contract_signed_at: m.funderSigned, board_stage: stage, board_note: note, updated_at: now,
  } }]);
  // a deal whose steps were clicked on its page is shown from that history, so the history follows too
  const log = await repo.find("Audit_Log", { entity_type: "contract_tracking", entity_id: sub.deal_id });
  if (log.length) {
    const state = contractState(log as never), want: [ContractEvent, boolean][] = [["sent", !!m.sent], ["merchant_signed", !!m.merchantSigned], ["funder_signed", !!m.funderSigned]];
    const changes = want.filter(([e, on]) => on !== (state[e] !== undefined));
    if (changes.length) await audit(repo, actor, changes.map(([e, on]) => ({ merchant_id: sub.merchant_id, entity_type: "contract_tracking", entity_id: sub.deal_id, action: on ? e : `${e}:undo`, new_value: e })));
  }
  const deal = await repo.get("Deals", sub.deal_id);
  const status = m.merchantSigned && m.funderSigned ? STATUS.done : m.merchantSigned ? "contract" : m.sent ? STATUS.merchant : STATUS.replied;
  // a won or lost deal is left alone, and an early deal is not pushed back by a card that has not reached the contract
  if (deal && !["deal won", "deal lost", status].includes(deal.status) && (status !== "underwriting" || ["request contract", "contract", "final & stips"].includes(deal.status))) {
    await repo.update("Deals", [{ id: deal.deal_id, set: { status, updated_at: now } }]);
    await repo.create("Deal_Status_History", [{ history_id: randomId("HIS"), deal_id: deal.deal_id, merchant_id: deal.merchant_id, old_status: deal.status, new_status: status, changed_by: actor, changed_at: now, note }]);
  }
}

/** A person dragged a card. Nothing is sent to anyone. */
export async function moveCard(repo: DataStore, sub: Row, stage: Stage, actor: string) {
  const now = new Date().toISOString(), old = marksOf(sub);
  // funded and declined are history entries, so this board and the Submissions page always agree
  const ended = (await repo.find("Submission_Events", { submission_id: sub.submission_id })).filter((e) => ["funded", "declined"].includes(e.kind) && e.kind !== stage && e.review_status !== "rejected");
  if (ended.length) await repo.update("Submission_Events", [...new Set(ended.map((e) => e.event_id))].map((id) => ({ id, set: { review_status: "rejected" } })));
  if (stage === "funded" || stage === "declined") {
    await repo.create("Submission_Events", [{ event_id: randomId("EVT"), submission_id: sub.submission_id, deal_id: sub.deal_id, merchant_id: sub.merchant_id, event_date: now, kind: stage, note: "Moved by you", next_action: "", data_json: "{}", email_id: "", source: "manual", review_status: "confirmed", actor, created_at: now }]);
    await repo.update("Lender_Submissions", [{ id: sub.submission_id, set: { board_note: "Moved by you", updated_at: now } }]);
    return;
  }
  const m: Marks = stage === "done" ? { sent: old.sent || now, merchantSigned: old.merchantSigned || now, funderSigned: old.funderSigned || now }
    : stage === "merchant" ? { sent: old.sent || now, merchantSigned: "", funderSigned: "" } : { sent: "", merchantSigned: "", funderSigned: "" };
  await save(repo, sub, m, stage, "Moved by you", actor);
}

/** What one email proves. Cards only go forward here. Returns null when the email moves nothing. */
export function fromEmail(old: Marks, e: Row, merchantEmails: string[]): Marks | null {
  const byMerchant = merchantEmails.some((a) => (e.from_email ?? "").toLowerCase().includes(a)) || e.from_name === e.merchant_name, date = e.email_date || new Date().toISOString();
  const toMerchant = `${e.to_email},${e.cc}`.toLowerCase().split(/[,;\s<>]+/).some((a) => a && merchantEmails.includes(a));
  const m = { ...old };
  if (e.ai_type === "contract_sent" && !byMerchant && toMerchant) m.sent ||= date;
  // each side can only speak for its own signature
  if (["sender", "both"].includes(e.ai_signed)) {
    if (byMerchant) m.merchantSigned ||= date; else m.funderSigned ||= date;
    m.sent ||= date;
  }
  return m.sent !== old.sent || m.merchantSigned !== old.merchantSigned || m.funderSigned !== old.funderSigned ? m : null;
}

/** Applies each newly read email to its card, once, oldest first. So a card you moved back stays there until a new email arrives. */
export async function applyEmails(repo: DataStore) {
  const emails = (await repo.list("Emails")).filter((e) => e.direction === "received" && e.ai_type && !e.ai_applied && e.submission_id)
    .sort((a, b) => (a.email_date ?? "").localeCompare(b.email_date ?? ""));
  let moved = 0;
  for (const e of emails) {
    const sub = await repo.get("Lender_Submissions", e.submission_id);
    if (sub) {
      const people = [(await repo.get("Merchants", sub.merchant_id))?.email, ...(await repo.find("Applicants", { merchant_id: sub.merchant_id })).map((a) => a.email)].filter(Boolean).map((a) => a!.toLowerCase());
      const m = fromEmail(marksOf(sub), e, people);
      if (m) { await save(repo, sub, m, "", `Moved by the email "${e.subject}"`, "email-ai"); await syncDealSubmissions(repo, sub.deal_id); await syncPipeline(repo, sub.deal_id); moved++; }
      else if (sub.board_stage === "funder" && e.from_name !== e.merchant_name) await repo.update("Lender_Submissions", [{ id: sub.submission_id, set: { board_stage: "" } }]);
    }
    await repo.update("Emails", [{ id: e.email_id, set: { ai_applied: "yes" } }]).catch((err) => console.error("could not mark email", err instanceof Error ? err.message : err));
  }
  return moved;
}
