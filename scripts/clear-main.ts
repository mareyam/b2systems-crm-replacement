/**
 * Empties the MAIN spreadsheet of records: every row below the header of every tab. Headers stay.
 * The Reconciliation "Live check" formula block is not a record and is left exactly as it is.
 * Takes a full local backup first. Preview by default; --apply clears.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { googleFetch } from "../lib/server/google-auth";
import { columnLetter } from "../lib/google-sheets/google-client";
if (!process.argv.includes("--main")) { console.error("Pass --main to confirm the target is the main spreadsheet."); process.exit(1); }
const id = process.env.GOOGLE_SPREADSHEET_ID!.trim(), apply = process.argv.includes("--apply");
const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}`, client = googleSheetsClient(id);
const q = (t: string) => `'${t.replace(/'/g, "''")}'`;
const meta = await (await googleFetch(`${base}?fields=sheets.properties(title,gridProperties)`)).json() as { sheets: { properties: { title: string; gridProperties: { rowCount: number; columnCount: number } } }[] };
const tabs = meta.sheets.map((s) => s.properties), data = await client.read(tabs.map((t) => t.title));

const plan: { tab: string; ranges: string[]; rows: number }[] = [];
for (const t of tabs) {
  const rows = data[t.title] ?? [], last = columnLetter(t.gridProperties.columnCount - 1);
  if (rows.length < 2) { plan.push({ tab: t.title, ranges: [], rows: 0 }); continue; }
  if (t.title === "Reconciliation") {
    // only real reconciliation records (REC-…); the Live check block below the header is kept
    const recs = rows.map((r, i) => ({ r, i })).filter(({ r, i }) => i > 0 && String(r[0]).startsWith("REC-"));
    plan.push({ tab: t.title, ranges: recs.map(({ i }) => `${q(t.title)}!A${i + 1}:${last}${i + 1}`), rows: recs.length });
  } else plan.push({ tab: t.title, ranges: [`${q(t.title)}!A2:${last}${t.gridProperties.rowCount}`], rows: rows.length - 1 });
}
console.table(plan.map((p) => ({ tab: p.tab, "records to clear": p.rows })));
const live = (data.Reconciliation ?? []).findIndex((r) => String(r[0]).startsWith("Live check"));
console.log(`Live check block: ${live >= 0 ? `kept, starts at row ${live + 1}` : "not found"}`);
if (!apply) { console.log("Preview only. Re-run with --apply."); process.exit(0); }

await mkdir(".private", { recursive: true });
const file = `.private/backup-before-clear-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await writeFile(file, JSON.stringify({ spreadsheet: id, savedAt: new Date().toISOString(), tabs: data }));
console.log("backup saved:", file);
const ranges = plan.flatMap((p) => p.ranges);
if (ranges.length) await googleFetch(`${base}/values:batchClear`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ranges }) }, false);

const after = await client.read(tabs.map((t) => t.title));
let bad = 0;
for (const t of tabs) {
  const b = data[t.title] ?? [], a = after[t.title] ?? [];
  if (JSON.stringify(a[0] ?? []) !== JSON.stringify(b[0] ?? [])) { bad++; console.log("HEADER CHANGED", t.title); }
  const left = a.slice(1).filter((r) => r.some((c) => c !== "" && c !== undefined)).length;
  const expected = t.title === "Reconciliation" ? (b.length > 1 ? b.slice(1).filter((r, i) => !String(r[0]).startsWith("REC-") && r.some((c) => c !== "")).length : 0) : 0;
  if (left !== expected) { bad++; console.log("ROWS LEFT", t.title, left, "expected", expected); }
}
const blockBefore = JSON.stringify((data.Reconciliation ?? []).slice(live)), blockAfter = JSON.stringify((after.Reconciliation ?? []).slice(live));
console.log(blockBefore === blockAfter ? "Verified: Live check block unchanged" : "WARNING: Live check block differs");
console.log(bad ? `WARNING: ${bad} problem(s)` : "Verified: every tab has its headers and no records");
process.exit(bad || blockBefore !== blockAfter ? 1 : 0);
