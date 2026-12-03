import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { googleSheetsClient } from "@/lib/google-sheets/google-client";
import { fundersSpreadsheetId } from "@/lib/server/env";
import { clearReferenceCache } from "@/lib/server/reference";
import { AppError, notFound } from "@/lib/server/errors";

/** PATCH { name, active }: switches the "Active (toggle)" cell of one funder in the funders spreadsheet to Yes or No. */
export const PATCH = handle(async (req) => {
  const i = await body(req, z.object({ name: z.string().min(1).max(200), active: z.boolean() }));
  const id = fundersSpreadsheetId();
  if (!id) throw new AppError("GOOGLE_FUNDERS_SPREADSHEET_ID is not set, so the sheet cannot be changed.", 400);
  const client = googleSheetsClient(id), tabs = await client.listTabs(), tab = tabs.find((t) => /^b2systems lenders$/i.test(t));
  if (!tab) throw new AppError('The "b2systems lenders" tab was not found.', 400);
  const grid = (await client.read([tab]))[tab] ?? [], head = (grid[0] ?? []).map((h) => String(h).trim().toLowerCase());
  const nameCol = head.indexOf("funder"), activeCol = head.findIndex((h) => h === "active (toggle)" || h === "active");
  if (nameCol < 0 || activeCol < 0) throw new AppError("The Funder or Active column was not found in the sheet.", 400);
  const row = grid.findIndex((r, y) => y > 0 && String(r[nameCol] ?? "").trim() === i.name.trim());
  if (row < 0) throw notFound("Funder");
  await client.update(tab, [{ row, col: activeCol, value: i.active ? "Yes" : "No" }]);
  clearReferenceCache();
  console.info(`funder ${i.name} set ${i.active ? "active" : "inactive"} by ${actorOf(req)}`);
  return { ok: true };
});
