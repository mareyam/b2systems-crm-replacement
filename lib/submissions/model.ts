/** What a lender submission looks like once its history is added up. Pure functions, no storage. */
import type { Row } from "@/types";

export const KINDS = { received: "Application received", review: "Under review", documents: "Documents requested", preapproved: "Pre-approved", approved: "Approved", offer: "Offer received", declined: "Declined", contract_requested: "Contract requested", funded: "Funded", note: "Note", balance: "Loan balance", none: "No decision" } as const;
export type Kind = keyof typeof KINDS;
export const OFFER_FIELDS = ["offer_amount", "factor_rate", "term", "frequency", "payment", "funded_amount", "decline_reason"] as const;
export type Offer = Partial<Record<(typeof OFFER_FIELDS)[number], string>>;
export const STATUSES = ["Not sent", "Submitted", "Application received", "Under review", "Documents requested", "Pre-approved", "Approved", "Offer received", "Contract requested", "Contract sent", "Merchant signed", "Funder signed", "Fully signed", "Funded", "Declined"] as const;
export type Status = (typeof STATUSES)[number];

export const data = (e: Row): Offer => { try { return JSON.parse(e.data_json || "{}"); } catch { return {}; } };
/** Events that count: typed by a person, read clearly from an email, or confirmed by a person. */
export const counts = (e: Row) => e.review_status !== "needs review" && e.review_status !== "rejected" && e.kind !== "none";
export const unique = (events: Row[]) => [...new Map(events.map((e) => [e.event_id, e])).values()].sort((a, b) => (a.event_date || "").localeCompare(b.event_date || ""));

export function summarise(sub: Row, events: Row[]) {
  const mine = unique(events.filter((e) => e.submission_id === sub.submission_id)), good = mine.filter(counts);
  // later values replace earlier ones, but anything a person typed or confirmed always wins over what was read from an email
  const person = (e: Row) => e.source === "manual" || e.review_status === "confirmed";
  const values: Offer = {};
  for (const e of [...good.filter((e) => !person(e)), ...good.filter(person)]) for (const [k, v] of Object.entries(data(e))) if (v && (OFFER_FIELDS as readonly string[]).includes(k)) values[k as keyof Offer] = String(v);
  let status: Status = sub.email_sent_date ? "Submitted" : "Not sent", decided = "";
  const rank = (s: Status) => STATUSES.indexOf(s);
  const up = (s: Status) => { if (rank(s) > rank(status)) status = s; };
  for (const e of good) {
    if (e.kind === "note" || e.kind === "balance") continue;
    const s = KINDS[e.kind as Kind] as Status;
    // a decline or a new approval is the lender's latest word and replaces the earlier one
    if (e.kind === "declined" || (status === "Declined" && ["approved", "preapproved", "offer", "funded"].includes(e.kind))) status = s; else up(s);
    if (["approved", "preapproved", "offer", "declined", "funded"].includes(e.kind)) decided = e.event_date;
  }
  const merchantSigned = sub.merchant_contract_status === "Signed", funderSigned = sub.contract_status === "Signed";
  if ((status as Status) !== "Declined") {
    if (sub.merchant_contract_sent_at || sub.contract_sent_at) up("Contract sent");
    if (merchantSigned) up("Merchant signed");
    if (funderSigned) up("Funder signed");
    if (merchantSigned && funderSigned) up("Fully signed");
  }
  const final = status as Status;
  return {
    status: final, decided, values, events: mine, review: mine.filter((e) => e.review_status === "needs review"),
    approved: ["Pre-approved", "Approved", "Offer received", "Contract requested", "Contract sent", "Merchant signed", "Funder signed", "Fully signed", "Funded"].includes(final),
    declined: final === "Declined", funded: final === "Funded", pending: ["Submitted", "Application received", "Under review", "Documents requested"].includes(final),
    contract: merchantSigned && funderSigned ? "Fully signed" : merchantSigned ? "Merchant signed" : funderSigned ? "Funder signed" : sub.merchant_contract_sent_at || sub.contract_sent_at ? "Sent" : "Not sent",
  };
}
export type Summary = ReturnType<typeof summarise>;

export const amount = (v?: string) => { const n = Number((v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };

/** A number the AI returns is kept only if it is really written in the email. */
export function written(value: string, text: string) {
  const plain = text.replace(/,/g, "").toLowerCase(), digits = value.replace(/[$,\s]/g, "").toLowerCase();
  if (!/\d/.test(digits)) return plain.includes(value.toLowerCase().trim());
  return (value.replace(/,/g, "").match(/\d+(\.\d+)?/g) ?? []).every((n) => {
    const num = Number(n);
    return new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?![\\d])`).test(plain) || (num >= 1000 && num % 100 === 0 && new RegExp(`(?<![\\d.])${String(num / 1000).replace(".", "\\.")}\\s?k\\b`).test(plain));
  });
}
