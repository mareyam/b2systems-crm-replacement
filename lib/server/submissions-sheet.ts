import { googleFetch } from "./google-auth";

/** The submissions spreadsheet is only ever READ here. */
export const SUBMISSIONS = { id: process.env.SUBMISSIONS_SPREADSHEET_ID?.trim() || "1xi2AsqbsDSPMYXtz-cB-_ISttGdTE3oriMby0F4MCB4", november: "1500657546" };

type Color = { red?: number; green?: number; blue?: number };
export type Cell = { text: string; link?: string; bg?: string; fg?: string; bold?: boolean };
type RawCell = { formattedValue?: string; hyperlink?: string; textFormatRuns?: { format?: { link?: { uri?: string } } }[]; effectiveFormat?: { backgroundColor?: Color; textFormat?: { foregroundColor?: Color; bold?: boolean } } };

const hex = (c: Color = {}) => "#" + [c.red, c.green, c.blue].map((v) => Math.round((v ?? 0) * 255).toString(16).padStart(2, "0")).join("");
export function toCell(raw: RawCell = {}): Cell {
  const f = raw.effectiveFormat, bg = f?.backgroundColor ? hex(f.backgroundColor) : "#ffffff";
  // a link on the whole cell, on part of its text, or an address typed as plain text
  const url = raw.hyperlink ?? raw.textFormatRuns?.find((r) => r.format?.link?.uri)?.format?.link?.uri ?? raw.formattedValue?.match(/https?:\/\/\S+/)?.[0];
  const link = url && /^(https?:|mailto:)/i.test(url) ? url : undefined;
  // a white cell keeps the app's own colours; a coloured one keeps the sheet's background and text colour
  return { text: raw.formattedValue ?? "", link, bold: f?.textFormat?.bold, ...(bg !== "#ffffff" ? { bg, fg: hex(f?.textFormat?.foregroundColor) } : {}) };
}

export async function readSubmissions(gid: string) {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${SUBMISSIONS.id}`;
  const meta = await (await googleFetch(`${base}?fields=sheets.properties(sheetId,title,hidden)`)).json();
  const tabs: { id: string; title: string }[] = (meta.sheets ?? []).filter((s: { properties: { hidden?: boolean } }) => !s.properties.hidden).map((s: { properties: { sheetId: number; title: string } }) => ({ id: String(s.properties.sheetId), title: s.properties.title }));
  const tab = tabs.find((t) => t.id === gid) ?? tabs[0];
  if (!tab) return { tabs, tab: undefined, rows: [] as Cell[][] };
  const fields = "sheets.data.rowData.values(formattedValue,hyperlink,textFormatRuns(format(link)),effectiveFormat(backgroundColor,textFormat(foregroundColor,bold)))";
  const range = encodeURIComponent(`'${tab.title.replace(/'/g, "''")}'`);
  const data = await (await googleFetch(`${base}?ranges=${range}&fields=${encodeURIComponent(fields)}`)).json();
  const all: Cell[][] = (data.sheets?.[0]?.data?.[0]?.rowData ?? []).map((r: { values?: RawCell[] }) => (r.values ?? []).map(toCell));
  // drop the empty rows and the empty columns on the right
  const rows = all.filter((r) => r.some((c) => c.text));
  const width = Math.max(0, ...rows.map((r) => r.reduce((n, c, i) => (c.text ? i + 1 : n), 0)));
  return { tabs, tab, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? { text: "" })) };
}
