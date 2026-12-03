import type { Row } from "@/types";

export interface EmailFilters { box: string; q: string; merchant: string; lender: string; deal: string; submission: string; status: string; from: string; to: string; sender: string; recipient: string; subject: string }
export const FILTER_KEYS = ["q", "merchant", "lender", "deal", "submission", "status", "from", "to", "sender", "recipient", "subject"] as const;
const has = (v: string, n: string) => v.toLowerCase().includes(n.trim().toLowerCase());

/** The emails that pass every filter that is filled in. Dates are compared as YYYY-MM-DD. */
export function filterEmails(rows: Row[], f: EmailFilters): Row[] {
  return rows.filter((e) => (f.box === "all" || !f.box || e.direction === f.box)
    && (!f.q || [e.subject, e.body_text, e.from_email, e.to_email, e.merchant_name, e.lender_name, e.deal_name].some((v) => has(v ?? "", f.q)))
    && (!f.merchant || e.merchant_id === f.merchant) && (!f.lender || e.lender_key === f.lender) && (!f.deal || e.deal_id === f.deal) && (!f.submission || e.submission_id === f.submission)
    && (!f.status || e.status === f.status) && (!f.from || (e.email_date ?? "").slice(0, 10) >= f.from) && (!f.to || (e.email_date ?? "").slice(0, 10) <= f.to)
    && (!f.sender || has(`${e.from_name} ${e.from_email}`, f.sender)) && (!f.recipient || has(`${e.to_name} ${e.to_email} ${e.cc}`, f.recipient)) && (!f.subject || has(e.subject ?? "", f.subject)));
}
export const newestFirst = (a: Row, b: Row) => (b.email_date ?? "").localeCompare(a.email_date ?? "");

/** Every email of one conversation, oldest first. */
export const threadOf = (rows: Row[], email: Row) => rows.filter((e) => e.thread_id && e.thread_id === email.thread_id).sort((a, b) => (a.email_date ?? "").localeCompare(b.email_date ?? ""));
export const bytes = (n: string) => { const v = Number(n); return !v ? "—" : v < 1024 ? `${v} B` : v < 1048576 ? `${Math.round(v / 1024)} KB` : `${(v / 1048576).toFixed(1)} MB`; };
/** Link to the conversation inside GoHighLevel, when both ids are known. */
export const ghlLink = (locationId: string, conversationId: string) => (locationId && conversationId ? `https://app.gohighlevel.com/v2/location/${encodeURIComponent(locationId)}/conversations/conversations/${encodeURIComponent(conversationId)}` : "");
