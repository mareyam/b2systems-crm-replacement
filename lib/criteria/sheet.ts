import { cleanName } from "@/lib/funders/names";
import { unavailableReason } from "@/lib/funders/match";

export type Grid = unknown[][];
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown): number | null => { if (typeof v === "number") return Number.isFinite(v) ? v : null; const t = text(v).replace(/[$,]/g, ""); return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null; };

export interface CriteriaTable { lenders: { col: number; name: string; label: string; off: string }[]; rows: { row: number; label: string; cells: string[] }[] }
/** The Criteria tab as a table: one column per lender, one row per criterion, exactly as written in the sheet. */
export function criteriaTable(grid: Grid): CriteriaTable {
  const head = grid[0] ?? [], n = Math.max(0, head.length - 1);
  const lenders = Array.from({ length: n }, (_, i) => { const raw = text(head[i + 1]); return { col: i, name: raw.replace(/\s+/g, " "), label: cleanName(raw), off: unavailableReason(raw) }; }).filter((l) => l.name);
  const rows = grid.slice(1).map((r, y) => ({ row: y + 1, label: text(r[0]), cells: Array.from({ length: n }, (_, i) => text(r[i + 1])) })).filter((r) => r.label || r.cells.some(Boolean));
  return { lenders, rows };
}

export const CRITERIA = [
  { key: "revenue", label: "MONTHLY GROSS REVENUE ($)", re: /^MONTHLY GROSS REVENUE/i, test: ">=" },
  { key: "tib", label: "TIME IN BUSINESS (Years)", re: /^TIME IN BUSINESS/i, test: ">=" },
  { key: "credit", label: "CREDIT SCORE MINIMUM", re: /^CREDIT SCORE/i, test: ">=" },
  { key: "nsf", label: "NSF MAXIMUM", re: /^NSF MAX/i, test: "<=" },
  { key: "posMin", label: "POSITIONS (MINIMUM)", re: /^POSITIONS \(MIN/i, test: ">=" },
  { key: "posMax", label: "POSITIONS (MAXIMUM)", re: /^POSITIONS \(MAX/i, test: "<=" },
  { key: "adb", label: "DAILY BALANCE ($)", re: /^DAILY BALANCE/i, test: ">=" },
  { key: "avgTx", label: "AVERAGE NUMBER OF TRANSACTIONS (MONTHLY)", re: /^AVERAGE NUMBER OF TRANS/i, test: ">=" },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];
export interface LenderLimits { name: string; label: string; off: string; limits: Record<CriterionKey, number | null> }

/** Numeric limits per lender, read from the rows of the Criteria tab by their labels. */
export function lenderLimits(grid: Grid): LenderLimits[] {
  const rowOf = (re: RegExp) => grid.find((r) => re.test(text(r[0])));
  const rows = Object.fromEntries(CRITERIA.map((c) => [c.key, rowOf(c.re)])) as Record<CriterionKey, unknown[] | undefined>;
  return (grid[0] ?? []).slice(1).map((h, i) => ({ h: text(h), i })).filter((x) => x.h).map(({ h, i }) => ({
    name: h.replace(/\s+/g, " "), label: cleanName(h), off: unavailableReason(h),
    limits: Object.fromEntries(CRITERIA.map((c) => [c.key, num(rows[c.key]?.[i + 1])])) as Record<CriterionKey, number | null>,
  }));
}

export type Mark = "✔" | "❌" | "";
/**
 * The Dashboard tab's rule for one criterion. Revenue, time in business, credit score, minimum positions, daily balance and
 * average transactions pass when the merchant's value is at least the lender's number. NSF and maximum positions pass when it is not above.
 * No lender number (or no merchant value) leaves the cell blank.
 */
export function mark(test: ">=" | "<=", value: number | null, limit: number | null): Mark {
  if (limit === null || value === null) return "";
  return (test === ">=" ? value >= limit : value <= limit) ? "✔" : "❌";
}

export interface Score { marks: Mark[]; match: number; not: number; blank: number; compliance: number }
/** As in the sheet: compliance = matches ÷ (matches + misses + blanks). */
export function score(l: LenderLimits, params: Record<CriterionKey, number | null>): Score {
  const marks = CRITERIA.map((c) => mark(c.test, params[c.key], l.limits[c.key]));
  const match = marks.filter((m) => m === "✔").length, not = marks.filter((m) => m === "❌").length, blank = marks.length - match - not;
  return { marks, match, not, blank, compliance: match / marks.length };
}

export interface DashboardInfo { params: { key: CriterionKey; label: string; value: number | null }[]; lists: { title: string; items: string[] }[]; notes: string[] }
/** The Dashboard tab's starting values, its hand-typed lender lists (A paper, B, C, C-D and others) and its contact notes. */
export function dashboardInfo(grid: Grid): DashboardInfo {
  const params = CRITERIA.map((c) => { const r = grid.slice(1, 12).find((x) => c.re.test(text(x[0]))); return { key: c.key, label: c.label, value: r ? num(r[1]) : null }; });
  const lists: DashboardInfo["lists"] = [], notes: string[] = [];
  const top = grid.findIndex((r) => /^LIST OF LENDERS WITH 100%/i.test(text(r[0]))), start = top >= 0 ? top + 1 : 14, width = Math.max(0, ...grid.map((r) => r.length));
  for (let x = 2; x < width; x++) {
    const col = grid.slice(start).map((r) => text(r[x])).filter(Boolean);
    if (!col.length) continue;
    const titled = /\b(PAPER|POSITIONS|C-D)\b/i.test(col[0]) || (x >= 3 && x <= 8 && text(grid[start]?.[x]) !== "");
    if (x >= 9) notes.push(...col); else lists.push({ title: titled ? col[0] : "Other lists", items: titled ? col.slice(1) : col });
  }
  return { params, lists, notes };
}

/** The Dont Fund Trucking tab: the names under its heading. */
export function truckingList(grid: Grid) { return grid.map((r) => text(r[0])).filter((v, i) => v && !(i === 0 && /list of lenders/i.test(v))); }
