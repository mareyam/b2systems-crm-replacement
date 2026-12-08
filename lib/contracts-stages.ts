import { summarise } from "@/lib/submissions/model";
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
