import type { Transaction } from "@/types";
import { labelOf } from "./classify";
/** Text starting with =,+,-,@ is prefixed so spreadsheets never run it as a formula. */
const text = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
export const toCsv = (rows: Transaction[]) => ["date,description,amount,direction,category,classification,pdf_section,pdf_page,statement_id,tx_id",
  ...rows.map((t) => [t.date, text(t.description), t.amount.toFixed(2), t.direction, text(t.category), text(labelOf(t)), text(t.pdf_section), t.pdf_page ?? "", t.statement_id, t.tx_id].join(","))].join("\n");
