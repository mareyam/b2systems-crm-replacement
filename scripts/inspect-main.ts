/** READ-ONLY: saves a local backup of every tab's values and prints the layout. Writes nothing to Google. */
import { mkdir, writeFile } from "node:fs/promises";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { Repository } from "../lib/google-sheets/repository";
const id = process.env.GOOGLE_SPREADSHEET_ID!.trim();
const client = googleSheetsClient(id);
const tabs = await client.listTabs(), data = await client.read(tabs);
await mkdir(".private", { recursive: true });
const file = `.private/backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await writeFile(file, JSON.stringify({ spreadsheet: id, savedAt: new Date().toISOString(), tabs: data }));
console.log("backup:", file);
console.table(tabs.map((t) => ({ tab: t, rows: data[t]?.length ?? 0, cols: Math.max(0, ...(data[t] ?? []).map((r) => r.length)), header: (data[t]?.[0] ?? []).slice(0, 6).join(" | ") })));
const rec = data.Reconciliation ?? [];
const live = rec.findIndex((r) => String(r[0]).startsWith("Live check"));
console.log("Reconciliation rows:", rec.length, "| 'Live check' block starts at row index:", live, "| block rows:", live >= 0 ? rec.length - live : 0);
console.log("Reconciliation header:", (rec[0] ?? []).join(" | "));
console.log("Rows before block:", live >= 0 ? live : rec.length);
for (const r of rec.slice(Math.max(0, live - 1), live + 12)) console.log(JSON.stringify(r).slice(0, 160));
console.table((await new Repository(client, 0).schemaStatus()).map((s) => ({ tab: s.tab, exists: s.exists, add: s.missing.join(", ") })));
