/** Copies the emails already logged in Lender_Outreach into the Emails tab. Safe to run again. */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { backfillOutreach } from "../lib/server/emails";
const repo = new Repository(googleSheetsClient(process.env.GOOGLE_SPREADSHEET_ID!.trim()), 0);
console.log(`Added ${await backfillOutreach(repo, process.env.GHL_SENDER_EMAIL?.trim() ?? "", process.env.GHL_SENDER_NAME?.trim() ?? "")} email(s) to the Emails tab.`);
