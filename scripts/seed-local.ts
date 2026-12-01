/** Seeds LOCAL test mode only (.local-data/). Never touches Google. */
import { rm } from "node:fs/promises";
import path from "node:path";
import { Repository } from "../lib/google-sheets/repository";
import { localSheetsClient } from "../lib/google-sheets/local-client";
import { localStore } from "../lib/google-drive/drive";
import { ingestStatement } from "../lib/bank-statements/ingest";
import { existingBook, extraction } from "../tests/fixtures/book";
const dir = path.join(process.cwd(), ".local-data"), file = path.join(dir, "book.json");
await rm(dir, { recursive: true, force: true });
const client = localSheetsClient(file);
for (const [tab, rows] of Object.entries(existingBook())) { await client.addTab(tab, rows[0].map(String)); if (rows.length > 1) await client.append(tab, rows.slice(1)); }
const repo = new Repository(client, 0);
await repo.setupSchema();
for (const id of ["aug", "oct"] as const)
  console.log(await ingestStatement({ repo, files: localStore(path.join(dir, "pdfs")), extract: async () => extraction(id) }, { dealId: "DEAL-SAMPLE01", filename: `placeholder-${id}.pdf`, data: Buffer.from(`%PDF- placeholder ${id}`), actor: "seed" }));
