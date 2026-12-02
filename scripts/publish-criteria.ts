/**
 * Adds the lender-criteria workbook to the funders spreadsheet as new tabs, exactly as in the Excel file
 * (values, formulas and formatting). It uploads the file as a temporary Google Sheet, copies each tab across,
 * renames the copies, then deletes the temporary sheet. Existing tabs are never touched; tabs that already exist are skipped.
 * Usage: publish-criteria.ts <criteria.xlsx> --target <funders spreadsheet id> [--apply]
 */
import { readFile } from "node:fs/promises";
import { googleFetch } from "../lib/server/google-auth";

const file = process.argv.find((a) => a.endsWith(".xlsx")), target = process.argv[process.argv.indexOf("--target") + 1], apply = process.argv.includes("--apply");
if (!file || !target || target.startsWith("--")) throw new Error("Usage: publish-criteria.ts <criteria.xlsx> --target <spreadsheet id> [--apply]");
const sheets = "https://sheets.googleapis.com/v4/spreadsheets", json = { "content-type": "application/json" };
const tabsOf = async (id: string) => ((await (await googleFetch(`${sheets}/${id}?fields=sheets.properties(sheetId,title)`)).json()).sheets as { properties: { sheetId: number; title: string } }[]).map((s) => s.properties);

const existing = (await tabsOf(target)).map((t) => t.title);
console.log("target tabs now:", existing.join(", "));
if (!apply) { console.log("Preview only. Re-run with --apply to add the criteria tabs."); process.exit(0); }

const boundary = "b" + Date.now(), bytes = await readFile(file);
const body = Buffer.concat([Buffer.from(`--${boundary}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify({ name: "TEMP lender criteria import (safe to delete)", mimeType: "application/vnd.google-apps.spreadsheet" })}\r\n--${boundary}\r\ncontent-type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--`)]);
const temp = (await (await googleFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body }, false)).json()).id as string;
console.log("temporary sheet created");
try {
  for (const t of await tabsOf(temp)) {
    if (existing.includes(t.title)) { console.log(`skip "${t.title}" (already in the target)`); continue; }
    const copy = await (await googleFetch(`${sheets}/${temp}/sheets/${t.sheetId}:copyTo`, { method: "POST", headers: json, body: JSON.stringify({ destinationSpreadsheetId: target }) }, false)).json();
    await googleFetch(`${sheets}/${target}:batchUpdate`, { method: "POST", headers: json, body: JSON.stringify({ requests: [{ updateSheetProperties: { properties: { sheetId: copy.sheetId, title: t.title }, fields: "title" } }] }) }, false);
    console.log(`added tab "${t.title}"`);
  }
} finally {
  await googleFetch(`https://www.googleapis.com/drive/v3/files/${temp}`, { method: "DELETE" }, false).then(() => console.log("temporary sheet deleted"), (e) => console.log("WARNING: could not delete the temporary sheet:", e instanceof Error ? e.message : e));
}
console.table((await tabsOf(target)).map((t) => ({ gid: t.sheetId, tab: t.title })));
