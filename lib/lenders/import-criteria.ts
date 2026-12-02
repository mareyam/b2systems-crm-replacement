import type { Lender } from "@/types";

type Grid = unknown[][];
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
const num = (v: unknown): string => { const n = typeof v === "number" ? v : Number(text(v).replace(/[$,]/g, "")); return text(v) !== "" && Number.isFinite(n) ? String(n) : ""; };
const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const cell = (g: Grid, r: number, c: number) => g[r]?.[c];

/** Row labels in column A that map to Lenders columns. Matched by text, not row number, so a re-ordered sheet still imports. */
const FIELDS: [RegExp, string][] = [
  [/^MONTHLY GROSS REVENUE/i, "revenue"], [/^TIME IN BUSINESS/i, "tib"], [/^CREDIT SCORE/i, "credit"], [/^NSF MAX/i, "nsf"],
  [/^POSITIONS \(MIN/i, "posMin"], [/^POSITIONS \(MAX/i, "posMax"], [/^DAILY BALANCE/i, "adb"], [/^AVERAGE NUMBER OF TRANS/i, "avgTx"],
  [/^RESTRICTED INDUSTR/i, "industry"], [/^ADDITIONAL NOTES/i, "notes"], [/^FUND PRIOR DEFAULTS/i, "defaults"], [/^APPLICATION SUBMISSION/i, "submission"],
];

export interface ImportResult { lenders: Lender[]; warnings: string[] }

/**
 * Turns the broker "criteria" sheet (one column per lender, one row per criterion) into Lenders rows.
 * Only criteria that map to a structured column become numbers. Free text is kept verbatim in source_note.
 * Nothing is guessed: unreadable or non-numeric cells stay blank.
 */
export function parseCriteria(criteria: Grid, noTrucking: unknown[][] = []): ImportResult {
  const warnings: string[] = [];
  const rowOf: Record<string, number[]> = {};
  criteria.forEach((row, r) => { const label = text(row[0]); const f = FIELDS.find(([re]) => re.test(label)); if (f) (rowOf[f[1]] ??= []).push(r); });
  for (const need of ["revenue", "tib", "credit", "nsf", "posMax"]) if (!rowOf[need]) warnings.push(`Criteria row "${need}" not found; that criterion is left blank for every lender.`);

  const first = (key: string, col: number) => { for (const r of rowOf[key] ?? []) { const v = cell(criteria, r, col); if (text(v)) return v; } return undefined; };
  const nt = noTrucking.map((r) => text(r[0])).filter((v) => v && !/^list of lenders/i.test(v));
  const ntKeys = nt.map((v) => ({ raw: v, key: slug(v.replace(/\{.*?\}/g, "")), conditional: /\{.*\}/.test(v) }));

  const out: Lender[] = [], seen = new Set<string>();
  const header = criteria[0] ?? [];
  for (let c = 1; c < header.length; c++) {
    const full = text(header[c]);
    if (!full) continue;
    const tier = full.match(/\((\d)\)\s*$/)?.[1] ?? "";
    const name = full.replace(/\s*\((\d)\)\s*$/, "").trim() || full;
    let id = `LND-${slug(name).replace(/ /g, "-").slice(0, 40)}`;
    if (seen.has(id)) id += `-${c}`;
    seen.add(id);

    const tibYears = num(first("tib", c)), notes: string[] = [];
    if (tier) notes.push(`Priority tier ${tier} (from the criteria sheet).`);
    const posMin = num(first("posMin", c)); if (posMin && Number(posMin) > 0) notes.push(`Minimum existing positions: ${posMin} (not enforced by the app).`);
    const avgTx = num(first("avgTx", c)); if (avgTx) notes.push(`Average number of transactions: ${avgTx} (not enforced by the app).`);
    if (num(first("nsf", c))) notes.push("NSF maximum as listed; the sheet does not say per month or per statement period, so the app applies it to the worst month.");
    if (num(first("adb", c))) notes.push('"Daily balance" as listed is applied as minimum average daily balance.');
    const industry = text(first("industry", c)); if (industry) notes.push(`Restricted industries (as written): ${industry.slice(0, 1200)}`);
    const extra = text(first("notes", c)); if (extra) notes.push(`Notes: ${extra.slice(0, 1200)}`);
    const defaults = text(first("defaults", c)); if (defaults) notes.push(`Prior defaults / other: ${defaults.slice(0, 600)}`);

    const subRow = (rowOf.submission ?? [])[0];
    const submission = subRow === undefined ? "" : [text(cell(criteria, subRow, c)), text(criteria[subRow + 1]?.[0]) === "" ? text(cell(criteria, subRow + 1, c)) : ""].filter(Boolean).join("\n");
    const restricted: string[] = [];
    const hit = ntKeys.find((n) => n.key && (slug(name) === n.key || slug(name).startsWith(n.key + " ") || n.key.startsWith(slug(name) + " ")));
    if (hit && !hit.conditional) restricted.push("trucking");
    if (hit?.conditional) notes.push(`Trucking: listed with conditions "${hit.raw}" (not enforced by the app).`);

    out.push({
      lender_id: id, lender_name: name,
      min_monthly_revenue: num(first("revenue", c)),
      min_time_in_business_months: tibYears ? String(Math.round(Number(tibYears) * 12)) : "",
      min_credit_score: num(first("credit", c)),
      min_avg_daily_balance: num(first("adb", c)),
      max_nsf_per_month: num(first("nsf", c)),
      max_negative_days: "",
      max_existing_positions: num(first("posMax", c)),
      restricted_industries: restricted.join(", "), allowed_states: "", min_funding: "", max_funding: "",
      source_note: notes.join(" | ").slice(0, 4000), submission_info: submission,
    } as Lender);
  }
  const names = ntKeys.filter((n) => !out.some((l) => { const k = slug(l.lender_name); return k === n.key || k.startsWith(n.key + " ") || n.key.startsWith(k + " "); }));
  if (names.length) warnings.push(`${names.length} lender(s) in the no-trucking list matched no criteria column: ${names.map((n) => n.raw).join(", ")}`);
  return { lenders: out, warnings };
}
