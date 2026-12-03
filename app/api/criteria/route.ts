import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { googleSheetsClient } from "@/lib/google-sheets/google-client";
import { fundersSpreadsheetId } from "@/lib/server/env";
import { clearReferenceCache } from "@/lib/server/reference";
import { AppError } from "@/lib/server/errors";

/** PATCH { row, col, value }: changes one cell of the Criteria tab in the funders spreadsheet (row and col count from 0, row 0 is the header). */
export const PATCH = handle(async (req) => {
  const i = await body(req, z.object({ row: z.number().int().min(1).max(2000), col: z.number().int().min(1).max(300), value: z.string().max(5000) }));
  const id = fundersSpreadsheetId();
  if (!id) throw new AppError("GOOGLE_FUNDERS_SPREADSHEET_ID is not set, so the sheet cannot be changed.", 400);
  await googleSheetsClient(id).update("Criteria", [{ row: i.row, col: i.col, value: i.value.trim() }]);
  clearReferenceCache();
  console.info(`criteria cell changed by ${actorOf(req)}: row ${i.row + 1}, col ${i.col + 1}`);
  return { ok: true };
});
