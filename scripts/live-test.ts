/** Writes two clearly labelled TEST merchants to the spreadsheet COPY and Drive folder. Records remain. */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { driveStore } from "../lib/google-drive/drive";
import { requireSchema } from "../lib/data/ready";
import { twoMerchantScenario } from "../tests/scenario";
import { requireCopy } from "./guard";
const repo = new Repository(googleSheetsClient(requireCopy()), 5000);
await requireSchema(repo);
const tag = new Date().toISOString().replace(/\D/g, "").slice(4, 14);
const checks = await twoMerchantScenario(repo, driveStore(process.env.GOOGLE_DRIVE_FOLDER_ID!.trim()), tag);
console.table(checks);
console.log(`${checks.filter((c) => c.ok).length}/${checks.length} passed (tag ${tag})`);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
