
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
  return {
    listTabs,
    async read(tabs) {
      if (!tabs.length) return {};
      const p = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "FORMATTED_STRING" });
      for (const t of tabs) p.append("ranges", q(t));
      const r = await (await googleFetch(`${base}/values:batchGet?${p}`)).json();
      return Object.fromEntries(tabs.map((t, i) => [t, (r.valueRanges?.[i]?.values ?? []) as Cell[][]]));
    },
    async append(tab, rows) {
      // RAW: statement text is never interpreted as a formula. Appends are not blindly retried
      // (a retry after an ambiguous failure could duplicate rows); the repository re-checks IDs.
      await post(`${base}/values/${encodeURIComponent(q(tab))}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows }, false);
    },
    async update(tab, cells: CellUpdate[]) {
      if (!cells.length) return;
      await post(`${base}/values:batchUpdate`, { valueInputOption: "RAW", data: cells.map((c) => ({ range: `${q(tab)}!${columnLetter(c.col)}${c.row + 1}`, values: [[c.value]] })) });
    },
    async addTab(tab, header) {
      if (!(await listTabs()).includes(tab)) await post(`${base}:batchUpdate`, { requests: [{ addSheet: { properties: { title: tab } } }] }, false);
      await this.update(tab, header.map((value, col) => ({ row: 0, col, value })));
    },
  };
}
