import { z } from "zod";
const text = z.string().trim().max(300).default("");
const digits = z.string().trim().regex(/^\d{0,4}$/, "must be a whole number").default("");
export const merchantFields = {
  legal_name: z.string().trim().min(1).max(200), owner: text, address: text, industry: text,
  state: z.string().trim().max(2).default(""), email: z.union([z.literal(""), z.email()]).default(""), phone: text,
  time_in_business_months: digits, credit_score: digits,
};
export const DEAL_STATUSES = ["new", "processing", "awaiting review", "in underwriting", "approved to submit", "declined", "closed"] as const;
