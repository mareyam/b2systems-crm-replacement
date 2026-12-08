import { parseWorkbook, type Sheet } from "@/lib/stats/parse";
import type { StatsData } from "@/lib/stats/types";
import { googleFetch } from "./google-auth";
import { SUBMISSIONS } from "./submissions-sheet";

const base = () => `https://sheets.googleapis.com/v4/spreadsheets/${SUBMISSIONS.id}`;
const g = globalThis as unknown as { __stats?: { at: number; data: Promise<StatsData> } };

async function load(): Promise<StatsData> {
  const meta = await (await googleFetch(`${base()}?fields=sheets.properties(title,hidden)`)).json();
  const titles: string[] = meta.sheets.filter((s: { properties: { hidden?: boolean } }) => !s.properties.hidden).map((s: { properties: { title: string } }) => s.properties.title);
  const q = titles.map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'`)}`).join("&");
  const v = await (await googleFetch(`${base()}/values:batchGet?${q}`)).json();
  return parseWorkbook(titles.map((title, i): Sheet => ({ title, rows: v.valueRanges[i].values ?? [] })));
}
/** The submissions workbook, parsed. Read only, kept for a minute; refreshStats() makes the next call read it again. */
export function statsData(): Promise<StatsData> {
  if (!g.__stats || Date.now() - g.__stats.at > 60_000) {
    const data = load();
    g.__stats = { at: Date.now(), data };
    data.catch(() => { g.__stats = undefined; });
  }
  return g.__stats.data;
}
export const refreshStats = () => { g.__stats = undefined; };
