import { z } from "zod";
const money = z.number().nullable();
export const ExtractionSchema = z.object({
  bank_name: z.string().nullable(),
  account_holder: z.string().nullable(),
  account_last4: z.string().nullable(),
  period_start: z.string().nullable().describe("YYYY-MM-DD"),
  period_end: z.string().nullable().describe("YYYY-MM-DD"),
  opening_balance: money,
  closing_balance: money,
  bank_average_balance: money,
  page_count: z.number().int().nullable(),
  summary_sections: z.array(z.object({ label: z.string(), transaction_sections: z.array(z.string()), count: z.number().int().nullable(), amount: money })),
  daily_balances: z.array(z.object({ date: z.string(), balance: z.number() })),
  transactions: z.array(z.object({
    date: z.string().nullable(), description: z.string(), amount: money.describe("Positive magnitude"),
    direction: z.enum(["credit", "debit"]).nullable(), section: z.string().nullable(), page: z.number().int().nullable(),
    check_number: z.string().nullable(), running_balance: money, source_text: z.string(),
    confidence: z.enum(["high", "medium", "low"]),
  })),
  warnings: z.array(z.string()),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
