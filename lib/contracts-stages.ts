import { summarise } from "@/lib/submissions/model";
import { contractState } from "@/lib/deals/contract";
import type { Row } from "@/types";

/** The columns of the contracts board. The GoHighLevel pipeline stages carry the same names. */
export const STAGE_NAMES = { funder: "Sent to funder", replied: "Funder replied", merchant: "Sent to merchant", done: "Fully signed", funded: "Amount funded", declined: "Declined" } as const;
export type Stage = keyof typeof STAGE_NAMES;

/** Which column one funder submission is in. */
export function columnOf(s: Row, events: Row[], replied: boolean): Stage {
  const sum = summarise(s, events);
  if (sum.funded) return "funded";
  if (sum.declined) return "declined";
  const funder = s.contract_status || "Not Sent", merchant = s.merchant_contract_status || "Not Sent";
  if (funder === "Signed" && merchant === "Signed") return "done";
  if (merchant !== "Not Sent") return "merchant";
  if (s.board_stage === "funder") return "funder"; // dragged back by a person, while no signature step says otherwise
  return replied || s.board_stage === "replied" ? "replied" : "funder";
}

/** A deal whose steps were clicked on its page is shown from that history, so its one submission takes its signature marks from there. */
export function withClickedSteps(subs: Row[], log: Row[]): Row[] {
  const marks = log.length ? contractState(log as never) : {};
  if (subs.length !== 1 || !Object.keys(marks).length) return subs;
  return [{ ...subs[0], contract_status: marks.funder_signed !== undefined ? "Signed" : "Not Sent", merchant_contract_status: marks.merchant_signed !== undefined ? "Signed" : marks.sent !== undefined ? "Sent" : "Not Sent",
    merchant_contract_sent_at: marks.sent ?? subs[0].merchant_contract_sent_at, merchant_contract_signed_at: marks.merchant_signed ?? subs[0].merchant_contract_signed_at, contract_signed_at: marks.funder_signed ?? subs[0].contract_signed_at }];
}

/** What GoHighLevel's status fields say for one submission, worked out from the same column our board shows. */
export function ghlStatuses(s: Row, col: Stage) {
  const merchantSigned = s.merchant_contract_status === "Signed", funderSigned = s.contract_status === "Signed", sent = Boolean(s.merchant_contract_sent_at || s.contract_sent_at || (s.merchant_contract_status && s.merchant_contract_status !== "Not Sent"));
  const both = merchantSigned && funderSigned;
  return {
    contract_status: both ? "signed" : sent ? "sent" : "not_sent",
    funding_status: col === "funded" ? "approved_funded" : col === "declined" ? "declined" : "pending",
    overall_contract_status: both ? "fully_signed" : merchantSigned || funderSigned ? "partially_signed" : sent ? "awaiting_merchant" : col === "replied" ? "awaiting_funder" : "not_started",
    funder_signature_status: funderSigned ? "reported_signed" : "not_signed", merchant_signature_status: merchantSigned ? "reported_signed" : "not_signed", fully_signed_status: both ? "yes" : "no",
  };
}
