import type { DataStore } from "@/lib/data/store";
import type { Lender, Row } from "@/types";
import { googleSheetsClient } from "@/lib/google-sheets/google-client";
import { toLender } from "@/lib/google-sheets/records";
import { parseFunders } from "@/lib/funders/parse";
import { parseCriteria } from "@/lib/lenders/import-criteria";
import { fundersSpreadsheetId } from "./env";

export interface Reference { funders: Row[]; lenders: Lender[]; source: "funders sheet" | "database"; error?: string }
const g = globalThis as unknown as { __ref?: { at: number; key: string; value: Reference } };
const TTL = 60_000;

/**
 * Funders and lender criteria. When GOOGLE_FUNDERS_SPREADSHEET_ID is set they are read live from that spreadsheet
 * (the funder directory tab, plus the Criteria and Dont Fund Trucking tabs), so editing the sheet changes matching.
 * Otherwise they come from the Funders and Lenders tabs of the database spreadsheet (local mode and tests).
 */
export async function referenceData(repo: DataStore): Promise<Reference> {
  const id = fundersSpreadsheetId();
  if (!id) return { funders: await repo.list("Funders").catch(() => []), lenders: (await repo.list("Lenders").catch(() => [])).map(toLender), source: "database" };
  if (g.__ref && g.__ref.key === id && Date.now() - g.__ref.at < TTL) return g.__ref.value;
  try {
    const client = googleSheetsClient(id), tabs = await client.listTabs();
    const data = await client.read(tabs);
    const directory = tabs.find((t) => /^b2systems lenders$/i.test(t)) ?? tabs.find((t) => String(data[t]?.[0]?.[0] ?? "").trim() === "Funder");
    const grid = (name: string) => (data[name] ?? []).map((r) => r.map((c) => (c === undefined || c === null ? "" : String(c))));
    const funders = directory ? parseFunders(grid(directory)).funders : [];
    const lenders = tabs.includes("Criteria") ? parseCriteria(data.Criteria ?? [], data["Dont Fund Trucking"] ?? []).lenders : [];
    const value: Reference = { funders: funders as unknown as Row[], lenders, source: "funders sheet" };
    g.__ref = { at: Date.now(), key: id, value };
    return value;
  } catch (e) {
    return { funders: [], lenders: [], source: "funders sheet", error: e instanceof Error ? e.message : String(e) };
  }
}

export interface CriteriaSheet { criteria: unknown[][]; dashboard: unknown[][]; trucking: unknown[][]; error?: string }
const c = globalThis as unknown as { __crit?: { at: number; key: string; value: CriteriaSheet } };
/** The three criteria tabs of the funders spreadsheet, exactly as written (cached for a minute). */
export async function criteriaSheet(): Promise<CriteriaSheet> {
  const id = fundersSpreadsheetId();
  if (!id) return { criteria: [], dashboard: [], trucking: [], error: "GOOGLE_FUNDERS_SPREADSHEET_ID is not set, so the criteria tabs cannot be read." };
  if (c.__crit && c.__crit.key === id && Date.now() - c.__crit.at < TTL) return c.__crit.value;
  try {
    const client = googleSheetsClient(id), tabs = await client.listTabs(), want = ["Criteria", "Dashboard", "Dont Fund Trucking"].filter((t) => tabs.includes(t));
    const data = await client.read(want);
    const value: CriteriaSheet = { criteria: data.Criteria ?? [], dashboard: data.Dashboard ?? [], trucking: data["Dont Fund Trucking"] ?? [] };
    if (want.length < 3) value.error = `Missing tab(s) in the funders spreadsheet: ${["Criteria", "Dashboard", "Dont Fund Trucking"].filter((t) => !tabs.includes(t)).join(", ")}.`;
    c.__crit = { at: Date.now(), key: id, value };
    return value;
  } catch (e) { return { criteria: [], dashboard: [], trucking: [], error: e instanceof Error ? e.message : String(e) }; }
}

/** Forget cached sheet reads so the next page load shows what was just written. */
export function clearReferenceCache() { delete (globalThis as unknown as { __crit?: unknown }).__crit; delete (globalThis as unknown as { __ref?: unknown }).__ref; }
