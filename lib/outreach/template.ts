/** The email a broker sends a lender about a merchant. Pure functions, used by the pop-up and by tests. */
export interface EmailContext {
  legalName: string; tradeName: string; industry: string; city: string; state: string;
  tibYears: number | null; owner: string; creditScore: string;
  months: string[]; monthlyRevenue: number | null; avgDailyBalance: number | null; nsfCount: number | null; negativeDays: number | null;
  positions: { name: string; payment: number; frequency: string; monthly: number }[];
  senderName: string;
  /** How many bank statements go with the email. */
  attached?: number;
}

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthName = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** Text in [square brackets] is something the sender still has to fill in. Sending is blocked until none is left. */
export const hasPlaceholder = (text: string) => /\[[^\]]+\]/.test(text);

export interface EmailFill { name?: string; amount?: string; purpose?: string }
/** `fill` holds what the sender types at the top of the pop-up; anything empty stays as a [bracket] to fill in. */
export function buildEmail(c: EmailContext, lender: string, fill: EmailFill = {}) {
  const place = [c.city, c.state].filter(Boolean).join(", ");
  const merchant = [
    `Business: ${c.legalName}${c.tradeName && c.tradeName !== c.legalName ? ` (DBA ${c.tradeName})` : ""}`,
    c.industry && `Industry: ${c.industry}`,
    place && `Location: ${place}`,
    c.tibYears !== null && `Time in business: ${Math.round(c.tibYears * 10) / 10} years`,
    c.owner && `Owner: ${c.owner}`,
    c.creditScore && `Credit score: ${c.creditScore}`,
  ].filter(Boolean) as string[];
  const span = c.months.length ? (c.months.length === 1 ? monthName(c.months[0]) : `${monthName(c.months[0])} to ${monthName(c.months[c.months.length - 1])}`) : "";
  const money = [
    c.monthlyRevenue !== null && `Average monthly revenue: ${usd(c.monthlyRevenue)}`,
    c.avgDailyBalance !== null && `Average daily balance: ${usd(c.avgDailyBalance)}`,
    c.nsfCount !== null && `NSF fees: ${c.nsfCount}`,
    c.negativeDays !== null && `Days with a negative balance: ${c.negativeDays}`,
  ].filter(Boolean) as string[];
  const loans = c.positions.length
    ? c.positions.map((p) => `- ${p.name}: ${usd(p.payment)} ${p.frequency}, about ${usd(p.monthly)} a month`)
    : ["- No existing loans or advances found on the statements"];
  const name = fill.name?.trim() || c.senderName.trim() || "[Your name]";
  const body = [
    `Hi ${lender} team,`,
    "",
    "We would like to work with you on a funding request. This merchant looks like a fit for your criteria.",
    "",
    "MERCHANT",
    ...merchant.map((l) => `- ${l}`),
    "",
    `BANK STATEMENTS${span ? ` (${c.months.length} month${c.months.length === 1 ? "" : "s"}: ${span})` : ""}`,
    ...(money.length ? money.map((l) => `- ${l}`) : ["- Not available yet"]),
    "",
    "EXISTING LOANS / ADVANCES",
    ...loans,
    "",
    "FUNDING REQUEST",
    `- Amount requested: ${fill.amount?.trim() || "[add amount]"}`,
    `- Use of funds: ${fill.purpose?.trim() || "[add purpose]"}`,
    "",
    c.attached ? `The bank statements (${c.attached} PDF${c.attached === 1 ? "" : "s"}) are attached to this email.` : "The application and bank statements are ready. Reply here and we will send them.",
    "",
    "Thank you,",
    name,
  ].join("\n");
  return { subject: `Funding request: ${c.legalName}${c.industry ? ` (${c.industry}` : ""}${c.industry && c.state ? `, ${c.state})` : c.industry ? ")" : ""}`, body };
}

/** Plain text to simple HTML for the email. */
export const toHtml = (text: string) => text.split("\n").map((l) => (l.trim() === "" ? "<br>" : `<div>${l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>`)).join("");

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
/** Email addresses found in free text (a sheet cell can hold several), without repeats. */
export const extractEmails = (text: string): string[] => [...new Set((text.match(EMAIL) ?? []).map((e) => e.toLowerCase().replace(/[.,;]+$/, "")))];
export const extractUrls = (text: string): string[] => [...new Set((text.match(/https?:\/\/[^\s,;)]+|(?:broker|partner|partners)\.[a-z0-9.-]+\.[a-z]{2,}[^\s,;)]*/gi) ?? []))];
/** "150k", "$150,000" and "1.2m" all become a number; anything else is not an amount. */
export function parseAmount(v: string): number | null {
  const m = v.trim().replace(/[$,\s]/g, "").match(/^(\d+(\.\d+)?)([km])?$/i);
  return m ? Number(m[1]) * (m[3]?.toLowerCase() === "k" ? 1e3 : m[3] ? 1e6 : 1) : null;
}
/** The amount as money text for the email, or the text as typed when it is not a plain number. */
export const formatAmount = (v: string) => { const n = parseAmount(v); return n === null ? v.trim() : `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`; };
export const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
