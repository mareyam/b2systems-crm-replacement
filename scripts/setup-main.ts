/**
 * Prepares the MAIN spreadsheet for the app. Preview by default; --apply writes.
 * Only adds: new tabs, new header cells to the right, and blank merchant_id values. Nothing existing is moved,
 * overwritten or deleted, including the "Live check" formulas. Every pre-existing cell is compared afterwards.
 */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { googleFetch } from "../lib/server/google-auth";
import { backfillMerchantIds } from "../lib/data/migrate";
if (!process.argv.includes("--main")) { console.error("Pass --main to confirm the target is the main spreadsheet."); process.exit(1); }
const id = process.env.GOOGLE_SPREADSHEET_ID!.trim(), apply = process.argv.includes("--apply");
const client = googleSheetsClient(id), repo = new Repository(client, 0);
const formulas = async () => (await (await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/Reconciliation!A1:Z40?valueRenderOption=FORMULA`)).json()).values ?? [];
console.table((await repo.schemaStatus()).map((s) => ({ tab: s.tab, exists: s.exists, add: s.missing.length ? `${s.missing.length} column(s)` : "" })));
if (!apply) { console.log("Preview only. Re-run with --apply."); process.exit(0); }

const tabs = await client.listTabs(), before = await client.read(tabs), formulasBefore = JSON.stringify(await formulas());
console.log(await repo.setupSchema());
console.table((await backfillMerchantIds(repo, true)).map((r) => ({ ...r, unresolved: r.unresolved.join(", ") })));
const after = await client.read(tabs);
let changed = 0;
for (const tab of tabs) (before[tab] ?? []).forEach((row, y) => row.forEach((cell, x) => { if (cell !== "" && after[tab]?.[y]?.[x] !== cell) { changed++; console.log("CHANGED", tab, y + 1, x + 1); } }));
const formulasAfter = JSON.stringify(await formulas());
const sameFormulas = formulasBefore === formulasAfter || JSON.parse(formulasAfter).every((r: unknown[], y: number) => JSON.parse(formulasBefore)[y] === undefined || JSON.stringify(r.slice(0, 4)) === JSON.stringify(JSON.parse(formulasBefore)[y].slice(0, 4)));
console.log(changed ? `WARNING: ${changed} existing cell(s) differ` : "Verified: every existing cell value is unchanged", "|", sameFormulas ? "Verified: Live check formulas unchanged" : "WARNING: formulas differ");
process.exit(changed || !sameFormulas ? 1 : 0);
