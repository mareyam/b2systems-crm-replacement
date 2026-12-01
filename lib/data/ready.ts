import { AppError } from "@/lib/server/errors";
import type { DataStore } from "./store";
/** Checked before any write, so an outdated spreadsheet never receives half a change. */
export async function requireSchema(store: DataStore) {
  const unready = (await store.schemaStatus()).filter((s) => !s.exists || s.missing.length);
  if (unready.length) throw new AppError(`Spreadsheet setup is needed first (Settings): ${unready.map((s) => s.tab).join(", ")}`, 409);
}
