/** Shows (default) or applies (--apply) the non-destructive spreadsheet changes. */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
const id = process.env.GOOGLE_SPREADSHEET_ID;
if (!id) throw new Error("Set GOOGLE_SPREADSHEET_ID");
const repo = new Repository(googleSheetsClient(id), 0);
if (process.argv.includes("--apply")) console.log(await repo.setupSchema());
else console.table((await repo.schemaStatus()).map((s) => ({ tab: s.tab, exists: s.exists, add: s.missing.join(", ") })));
