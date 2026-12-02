/** Imports a lender-criteria workbook into the Lenders tab of the configured backend. Adds or updates by lender_id; never deletes. */
import path from "node:path";
import readXlsxFile from "read-excel-file/node";
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { localSheetsClient } from "../lib/google-sheets/local-client";
import { requireSchema } from "../lib/data/ready";
import { parseCriteria } from "../lib/lenders/import-criteria";
import { requireTarget as requireCopy } from "./guard";

const file = process.argv.find((a) => a.endsWith(".xlsx"));
if (!file) throw new Error("Usage: import-lenders.ts <criteria.xlsx> [--apply]");
const apply = process.argv.includes("--apply");
const all = (await readXlsxFile(file)) as unknown as { sheet: string; data: unknown[][] }[];
const read = (name: string) => all.find((s) => s.sheet === name)?.data ?? [];
const { lenders, warnings } = parseCriteria(read("Criteria"), read("Dont Fund Trucking"));
console.log(`${lenders.length} lenders parsed`);
for (const w of warnings) console.log("WARNING:", w);
console.table(lenders.slice(0, 5).map((l) => ({ ...l, source_note: l.source_note.slice(0, 40) })));
if (!apply) { console.log("Preview only. Re-run with --apply to write."); process.exit(0); }

const local = process.env.DATA_BACKEND === "local";
const repo = new Repository(local ? localSheetsClient(path.join(process.cwd(), ".local-data", "book.json")) : googleSheetsClient(requireCopy()), local ? 0 : 5000);
if (local) await repo.setupSchema();
await requireSchema(repo);
await repo.upsert("Lenders", lenders as never);
const back = await repo.list("Lenders");
console.log(`Wrote ${lenders.length}; read back ${back.length} lender rows.`);
process.exit(back.length >= lenders.length ? 0 : 1);
