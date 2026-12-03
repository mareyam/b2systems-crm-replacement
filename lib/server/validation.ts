import { z } from "zod";
const text = z.string().trim().max(300).default("");
const digits = z.string().trim().regex(/^\d{0,4}$/, "must be a whole number").default("");
export const merchantFields = {
  legal_name: z.string().trim().min(1).max(200), owner: text, address: text, industry: text,
  state: z.string().trim().max(2).default(""), email: z.union([z.literal(""), z.email()]).default(""), phone: text,
  time_in_business_months: digits, credit_score: digits,
  trade_name: text, entity_type: text, website: text, city: text, zip: z.string().trim().max(12).default(""), country: text,
  incorporation_date: z.string().trim().max(20).default(""), tax_id_last4: z.string().trim().max(4).default(""), home_based: z.string().trim().max(5).default(""),
  monthly_revenue: z.string().trim().max(20).default(""), nsf_max: z.string().trim().max(5).default(""), positions_min: z.string().trim().max(5).default(""), positions_max: z.string().trim().max(5).default(""), daily_balance: z.string().trim().max(20).default(""),
};
/** Pipeline stages. The first block is what existing deals already use; edit this list to change the pipeline. */
export const DEAL_STATUSES = [
  "new", "processing", "awaiting review", "in underwriting", "approved to submit", "declined", "closed",
  "new lead", "application received", "documents requested", "documents received", "underwriting", "ready for lender submission",
  "submitted to lender", "offers received", "approved", "funded",
  "merged", "new submission", "iso review", "offer", "request contract", "contract", "final & stips", "deal won", "deal lost",
] as const;
