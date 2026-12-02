/**
 * Pipeline stages shown on the Deals board, in order. `statuses` are the stored Deal.status values (lower case)
 * that appear in that column, so deals created before the new stages still land somewhere sensible.
 * Edit this list to change the board and the dashboard grouping.
 */
export const STAGES = [
  { key: "new submission", label: "New submission", dot: "#8b9098", statuses: ["new", "new lead", "application received", "new submission"] },
  { key: "iso review", label: "ISO review", dot: "#4f86c6", statuses: ["awaiting review", "documents requested", "documents received", "iso review"] },
  { key: "processing", label: "Processing", dot: "#8b9098", statuses: ["processing"] },
  { key: "underwriting", label: "Underwriting", dot: "#4f86c6", statuses: ["in underwriting", "underwriting", "approved to submit", "ready for lender submission", "submitted to lender"] },
  { key: "offer", label: "Offer", dot: "#4f86c6", statuses: ["offers received", "approved", "offer"] },
  { key: "request contract", label: "Request contract", dot: "#8b9098", statuses: ["request contract"] },
  { key: "contract", label: "Contract", dot: "#4f86c6", statuses: ["contract"] },
  { key: "final & stips", label: "Final & stips", dot: "#4f86c6", statuses: ["final & stips"] },
  { key: "deal won", label: "Deal won", dot: "#3dd26f", statuses: ["funded", "deal won"] },
  { key: "deal lost", label: "Deal lost", dot: "#ec3f7c", statuses: ["declined", "closed", "deal lost"] },
] as const;
export type Stage = (typeof STAGES)[number];
/** A deal whose statements were moved into another deal. It is kept for history and hidden from lists. */
export const isMerged = (status: string) => status.trim().toLowerCase() === "merged";
const norm = (s: string) => s.trim().toLowerCase();
export const stageOf = (status: string): Stage => STAGES.find((s) => (s.statuses as readonly string[]).includes(norm(status))) ?? STAGES[0];
export const isClosed = (status: string) => ["deal won", "deal lost"].includes(stageOf(status).key);
export const isPending = (status: string) => ["new submission", "processing"].includes(stageOf(status).key);
export const isOffer = (status: string) => stageOf(status).key === "offer";
export const isWon = (status: string) => stageOf(status).key === "deal won";
export const isLost = (status: string) => stageOf(status).key === "deal lost";
export const STAGE_STATUSES = STAGES.flatMap((s) => s.statuses.filter((x) => x === s.key));
