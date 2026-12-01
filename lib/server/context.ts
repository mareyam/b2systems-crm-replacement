import path from "node:path";
import { Repository } from "@/lib/google-sheets/repository";
import { googleSheetsClient } from "@/lib/google-sheets/google-client";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { driveStore, localStore, type FileStore } from "@/lib/google-drive/drive";
import { backend, spreadsheetId } from "./env";
import { AppError } from "./errors";

const g = globalThis as unknown as { __repo?: Repository };
export const localDir = () => path.join(/* turbopackIgnore: true */ process.cwd(), ".local-data");
export function repo(): Repository {
  if (!g.__repo) {
    if (backend() === "local") g.__repo = new Repository(localSheetsClient(path.join(localDir(), "book.json")), 0);
    else {
      if (!spreadsheetId()) throw new AppError("GOOGLE_SPREADSHEET_ID is not configured. See Settings.", 503);
      g.__repo = new Repository(googleSheetsClient(spreadsheetId()));
    }
  }
  return g.__repo;
}
export function files(): FileStore {
  if (backend() === "local") return localStore(path.join(localDir(), "pdfs"));
  const folder = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
  if (!folder) throw new AppError("GOOGLE_DRIVE_FOLDER_ID is not configured. See Settings.", 503);
  return driveStore(folder);
}
