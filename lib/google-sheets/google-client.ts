
import { googleFetch } from "@/lib/server/google-auth";
import type { Cell, CellUpdate, SheetsClient } from "./client";

export const columnLetter = (i: number): string => (i >= 26 ? columnLetter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

export function googleSheetsClient(id: string): SheetsClient {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
  const post = (url: string, body: unknown, retry = true) => googleFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, retry);
  const listTabs = async () => {
    const r = await (await googleFetch(`${base}?fields=sheets.properties.title`)).json();
    return (r.sheets ?? []).map((s: { properties: { title: string } }) => s.properties.title) as string[];
  };
  /** Widens a tab's grid when a new column would fall outside it. Only ever adds columns to the right. */
  const ensureColumns = async (tab: string, needed: number) => {
    const r = await (await googleFetch(`${base}?fields=sheets.properties(sheetId,title,gridProperties.columnCount)`)).json();
    const p = (r.sheets ?? []).map((x: { properties: { sheetId: number; title: string; gridProperties?: { columnCount?: number } } }) => x.properties).find((x: { title: string }) => x.title === tab);
    if (!p || (p.gridProperties?.columnCount ?? 26) >= needed) return;
    await post(`${base}:batchUpdate`, { requests: [{ updateSheetProperties: { properties: { sheetId: p.sheetId, gridProperties: { columnCount: needed } }, fields: "gridProperties.columnCount" } }] }, false);
  };
  return {
    listTabs,
    async read(tabs) {
      if (!tabs.length) return {};
      const p = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "FORMATTED_STRING" });
      for (const t of tabs) p.append("ranges", q(t));
      const r = await (await googleFetch(`${base}/values:batchGet?${p}`)).json();
      return Object.fromEntries(tabs.map((t, i) => [t, (r.valueRanges?.[i]?.values ?? []) as Cell[][]]));
    },
    async append(tab, rows, startRow) {
      // RAW: statement text is never interpreted as a formula. Appends are not blindly retried
      // (a retry after an ambiguous failure could duplicate rows); the repository re-checks IDs.
      await post(`${base}/values/${encodeURIComponent(startRow ? `${q(tab)}!A${startRow}` : q(tab))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows }, false);
    },
    async update(tab, cells: CellUpdate[]) {
      if (!cells.length) return;
      await ensureColumns(tab, Math.max(...cells.map((c) => c.col)) + 1);
      await post(`${base}/values:batchUpdate`, { valueInputOption: "RAW", data: cells.map((c) => ({ range: `${q(tab)}!${columnLetter(c.col)}${c.row + 1}`, values: [[c.value]] })) });
    },
    async deleteRows(tab, rows) {
      const list = [...new Set(rows)].filter((r) => r > 0).sort((a, b) => b - a);
      if (!list.length) return;
      const r = await (await googleFetch(`${base}?fields=sheets.properties(sheetId,title)`)).json();
      const p = (r.sheets ?? []).map((x: { properties: { sheetId: number; title: string } }) => x.properties).find((x: { title: string }) => x.title === tab);
      if (!p) throw new Error(`Missing tab ${tab}`);
      // bottom rows first so earlier indexes stay valid; neighbouring rows go in one request
      const ranges: { start: number; end: number }[] = [];
      for (const i of list) { const last = ranges[ranges.length - 1]; if (last && last.start === i + 1) last.start = i; else ranges.push({ start: i, end: i + 1 }); }
      await post(`${base}:batchUpdate`, { requests: ranges.map((g) => ({ deleteDimension: { range: { sheetId: p.sheetId, dimension: "ROWS", startIndex: g.start, endIndex: g.end } } })) }, false);
    },
    async addTab(tab, header) {
      if (!(await listTabs()).includes(tab)) await post(`${base}:batchUpdate`, { requests: [{ addSheet: { properties: { title: tab } } }] }, false);
      await this.update(tab, header.map((value, col) => ({ row: 0, col, value })));
    },
  };
}
