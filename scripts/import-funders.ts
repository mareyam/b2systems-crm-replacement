/** Imports the funder directory CSV into the Funders tab. Adds or updates by funder_id; never deletes. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { localSheetsClient } from "../lib/google-sheets/local-client";
import { requireSchema } from "../lib/data/ready";
import { parseCsv, parseFunders } from "../lib/funders/parse";
import { requireTarget as requireCopy } from "./guard";
const file = process.argv.find((a) => a.endsWith(".csv"));
if (!file) throw new Error("Usage: import-funders.ts <funders.csv> [--apply]");
const { funders, warnings } = parseFunders(parseCsv(await readFile(file, "utf8")));
console.log(`${funders.length} funders parsed`); for (const w of warnings) console.log("WARNING:", w);
if (!process.argv.includes("--apply")) { console.log("Preview only. Re-run with --apply."); process.exit(0); }
const local = process.env.DATA_BACKEND === "local";
const repo = new Repository(local ? localSheetsClient(path.join(process.cwd(), ".local-data", "book.json")) : googleSheetsClient(requireCopy()), local ? 0 : 5000);
if (local) await repo.setupSchema();
await requireSchema(repo);
await repo.upsert("Funders", funders as never);
const back = await repo.list("Funders");
console.log(`Wrote ${funders.length}; read back ${back.length}.`);
process.exit(back.length >= funders.length ? 0 : 1);
