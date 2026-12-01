/** Preview by default; --apply changes the COPY only. Existing cells are verified unchanged afterwards. */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { googleFetch } from "../lib/server/google-auth";
import { backfillMerchantIds } from "../lib/data/migrate";
import { requireCopy } from "./guard";

const id = requireCopy(), apply = process.argv.includes("--apply");
const client = googleSheetsClient(id), repo = new Repository(client, 0);
const api = `https://sheets.googleapis.com/v4/spreadsheets/${id}`;
console.table((await repo.schemaStatus()).map((s) => ({ tab: s.tab, exists: s.exists, add: s.missing.join(", ") })));
if (!apply) { console.log("Preview only. Re-run with --apply."); process.exit(0); }

const tabs = await client.listTabs(), before = await client.read(tabs);
// 1. move the formula check block (cut/paste keeps the formulas)
const start = (before.Reconciliation ?? []).findIndex((r) => String(r[0]).startsWith("Live check"));
if (start >= 0 && !tabs.includes("Legacy_Checks")) {
  const post = async (requests: unknown[]) => (await googleFetch(`${api}:batchUpdate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requests }) }, false)).json();
  const meta = await (await googleFetch(`${api}?fields=sheets.properties(title,sheetId)`)).json();
  const source = meta.sheets.find((s: { properties: { title: string } }) => s.properties.title === "Reconciliation").properties.sheetId;
  const added = await post([{ addSheet: { properties: { title: "Legacy_Checks" } } }]);
  await post([{ cutPaste: { source: { sheetId: source, startRowIndex: start, endRowIndex: before.Reconciliation.length }, destination: { sheetId: added.replies[0].addSheet.properties.sheetId, rowIndex: 0, columnIndex: 0 }, pasteType: "PASTE_NORMAL" } }]);
  console.log("Moved the check block to Legacy_Checks");
}
console.log(await repo.setupSchema());
console.table((await backfillMerchantIds(repo, true)).map((r) => ({ ...r, unresolved: r.unresolved.join(", ") })));

// 2. every pre-existing value must be untouched (the moved block excepted)
const after = await client.read(tabs);
let changed = 0;
for (const tab of tabs) (before[tab] ?? []).forEach((row, y) => {
  if (tab === "Reconciliation" && start >= 0 && y >= start) return;
  row.forEach((cell, x) => { if (cell !== "" && after[tab]?.[y]?.[x] !== cell) changed++; });
});
console.log(changed ? `WARNING: ${changed} existing cell(s) differ` : "Verified: existing values unchanged");
process.exit(changed ? 1 : 0);
