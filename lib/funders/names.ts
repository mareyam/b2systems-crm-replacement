/** One comparable key per funder name, so "IOU Financial" and "IOU", or "Kapitus" and "Kapitus (1)", are recognised as the same company. */
export const nameKey = (s: string) =>
  s.toUpperCase().replace(/\(.*?\)|\{.*?\}/g, "").replace(/\b(LLC|INC|LLP|THE|FINANCIAL|FINANCE|CAPITAL|FUNDING|ADVANCE|GROUP|CASH|SERVICES|PLATFORM)\b/g, "").replace(/[^A-Z0-9]+/g, "");
/** The workbook name without its status notes: "FundKite (1) (INACTIVE)" becomes "FundKite". */
export const cleanName = (s: string) => s.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s*\{[^}]*\}\s*/g, " ").replace(/\s+/g, " ").trim() || s;
