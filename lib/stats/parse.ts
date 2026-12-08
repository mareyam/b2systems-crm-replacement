import type { Deal, DealStatus, Field, Funded, Link, NotAccepted, Note, Offer, StatsData } from "./types";

export type Sheet = { title: string; rows: string[][] };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export const monthOfTab = (title: string) => {
  const m = title.trim().match(/^([A-Za-z]+)\s+(20\d\d)$/), i = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return i < 0 ? "" : `${m![2]}-${String(i + 1).padStart(2, "0")}`;
};

/** "$15,000", "10k", "$1.2M" → a number. Only the first amount in the text. Plain numbers under 1,000 are not amounts. */
export function money(text: string): number | null {
  const m = (text ?? "").match(/\$\s?([\d,]+(?:\.\d+)?)\s?([kKmM])?(?![A-Za-z])|(?<![\d.])(\d+(?:\.\d+)?)\s?([kK])(?![A-Za-z])/);
  if (!m) return null;
  const n = Number((m[1] ?? m[3]).replace(/,/g, "")), unit = (m[2] ?? m[4] ?? "").toLowerCase();
  const v = n * (unit === "k" ? 1000 : unit === "m" ? 1e6 : 1);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** An offer or a request: figures under $1,000 in these cells are payments, not deal amounts. */
export const dealMoney = (text: string) => { const n = money(text); return n !== null && n >= 1000 ? n : null; };

export const nameKey = (s: string) => (s ?? "").toUpperCase().replace(/\bDBA\b.*$/, "").replace(/[^A-Z0-9]+/g, " ").replace(/\b(LLC|INC|CORP|CO|LTD|THE)\b/g, "").replace(/\s+/g, "");
export const lenderName = (s: string) => {
  const k = (s ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\b(THE|FINANCING|FINANCE|FUNDING|CAPITAL|ADVANCE|GROUP|LLC|INC|SOLUTIONS)\b/g, " ").replace(/\s+/g, " ").trim();
  return k || (s ?? "").trim().toUpperCase();
};

const DATE = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?/;
function isoDate(text: string, month: string) {
  const m = (text ?? "").trim().match(DATE); if (!m) return "";
  const mm = Number(m[1]), dd = Number(m[2]), y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(month.slice(0, 4));
  return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 ? `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}` : "";
}
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[A-Za-z]{2,}/;

export function offerState(approved: string, declined: string, status: string): DealStatus {
  const all = `${approved}\n${declined}\n${status}`;
  if (/(^|\n)\s*(\d{1,2}[-/]\d{1,2}([-/]\d{2,4})?:?\s*)?FUNDED\b/i.test(all)) return "Funded";
  if (/^\s*declin/i.test(approved) || /^\s*declin/i.test(status)) return "Declined";
  if (/rescind|withdrawn|formally withdrew|declined at closing/i.test(all)) return "Declined"; // an offer taken back is not an approval
  if (money(approved) !== null) return "Approved";
  if (declined.trim() && !/estimated renewal|link|portal|contract/i.test(declined)) return "Declined";
  if (/submitted|pending|waiting/i.test(`${approved} ${status}`)) return "Pending";
  return "Open";
}

function linksIn(text: string): Link[] {
  const seen = new Set<string>(), out: Link[] = [];
  for (const line of text.split("\n")) for (const raw of line.match(/https?:\/\/[^\s"<>|]+/g) ?? []) {
    const url = raw.replace(/[).,;]+$/, ""); if (seen.has(url)) continue; seen.add(url);
    const hint = `${line} ${url}`;
    out.push({ url, label: /mail\.google/i.test(url) ? "Gmail" : /decision[-_ ]?logic|loan-worx/i.test(hint) ? "DecisionLogic" : /contract|docusign|sign/i.test(hint) ? "Contract" : /plaid|bank/i.test(hint) ? "Bank link" : new URL(url).hostname.replace(/^www\./, "") });
  }
  return out;
}

/** "Total of Deposits: $83,339.25" lines, averaged over the months given. */
function revenueIn(notes: string): number | null {
  const values = [...notes.matchAll(/(?:total (?:of )?deposits(?:, additions & credits)?|true revenue|gross deposits)\s*:?\s*\$\s?([\d,.]+)/gi)].map((m) => Number(m[1].replace(/,/g, "").replace(/\.(?=\d{3}\b)/g, ""))).filter((n) => Number.isFinite(n) && n > 0 && n < 1e8);
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

/** A monthly tab is a list of merchant blocks. A block starts at a row with a date in column A; a block with no date starts two rows above its email. */
export function parseMonth(sheet: Sheet): { deals: Deal[]; headline: number | null; merged: number } {
  const month = monthOfTab(sheet.title), rows = sheet.rows;
  const at = (r: number, c: number) => (rows[r]?.[c] ?? "").trim();
  const head = rows.findIndex((r) => /^date:?$/i.test((r[0] ?? "").trim()));
  const first = head + 1 || 2;
  const headline = money((rows.slice(0, first).flat().join(" ").match(/Total Funded:\s*(\$\s?[\d,.]+)/i) ?? [])[1] ?? "");
  const starts: number[] = [];
  let lastEmail = -1;
  for (let r = first; r < rows.length; r++) {
    if (DATE.test(at(r, 0)) && at(r, 1) && !EMAIL.test(at(r, 1))) { starts.push(r); continue; }
    if (!EMAIL.test(at(r, 1))) continue;
    const begun = starts.length && starts[starts.length - 1] > lastEmail; // a date row already opened this block
    if (!begun) { let s = r; while (s > first && s > r - 2 && at(s - 1, 1) && s - 1 > lastEmail) s--; // not a new merchant: a second email on the next line, or the details under "business partner's info"
      const partner = rows.slice(Math.max(first, s - 3), s + 1).some((_, i) => /partner/i.test(at(Math.max(first, s - 3) + i, 1)));
      if (!starts.length || (s > starts[starts.length - 1] && r - lastEmail > 1 && !partner)) starts.push(s); }
    lastEmail = r;
  }
  const deals: Deal[] = [], byKey = new Map<string, Deal>();
  let merged = 0;
  starts.forEach((start, i) => {
    const end = starts[i + 1] ?? rows.length;
    const field = (r: number, c: number): Field => ({ v: at(r, c), row: r, col: c });
    let emailRow = -1;
    for (let r = start; r < Math.min(end, start + 8); r++) if (EMAIL.test(at(r, 1))) { emailRow = r; break; }
    let phoneRow = -1;
    for (let r = start; r < Math.min(end, start + 10); r++) if (/\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}/.test(at(r, 1))) { phoneRow = r; break; }
    const business = field(start, 1);
    if (!business.v) return;
    const offers: Offer[] = [], notes: string[] = [], agent: string[] = [];
    let date = "";
    for (let r = start; r < end; r++) {
      const a = at(r, 0);
      if (a) { if (!date) date = isoDate(a, month); if (!DATE.test(a) && !/^source/i.test(a)) agent.push(a.replace(/deal originator:|lead source:/gi, "").trim()); }
      if (at(r, 2)) {
        const state = offerState(at(r, 3), at(r, 4), at(r, 5));
        const amount = state === "Approved" || state === "Funded" ? dealMoney(at(r, 3)) : null;
        offers.push({ lender: field(r, 2), approved: field(r, 3), declined: field(r, 4), status: field(r, 5), state, amount });
      }
      for (let c = 3; c < (rows[r]?.length ?? 0); c++) if (at(r, c).length > 0) notes.push(at(r, c));
    }
    const text = notes.join("\n");
    const states = new Set(offers.map((o) => o.state));
    if ([3, 4, 5].some((c) => /(^|\n)\s*\d{1,2}[-/]\d{1,2}([-/]\d{2,4})?:?\s*FUNDED\b/i.test(at(start, c)))) states.add("Funded");
    const status: DealStatus = (["Funded", "Approved", "Pending", "Declined"] as DealStatus[]).find((s) => states.has(s)) ?? "Open";
    const amounts = offers.map((o) => o.amount).filter((n): n is number => n !== null);
    const deal: Deal = {
      id: `${sheet.title}#${start + 1}`, tab: sheet.title, month, date, row: start,
      business, owner: emailRow > start + 1 || (emailRow < 0 && start + 1 < end) ? field(start + 1, 1) : { v: "", row: start + 1, col: 1 },
      email: emailRow >= 0 ? field(emailRow, 1) : { v: "", row: start + 2, col: 1 }, phone: phoneRow >= 0 ? field(phoneRow, 1) : { v: "", row: start + 3, col: 1 },
      agent: [...new Set(agent)].filter(Boolean).slice(0, 3).join(", "), status, offers, notes: text.slice(0, 2500), links: linksIn(text).slice(0, 12),
      approved: amounts.length ? Math.max(...amounts) : null, // competing offers are not added together: the largest one counts
      requested: dealMoney((text.match(/Amount(?: Needed)?:\s*([^\n]+)/i) ?? [])[1] ?? ""), monthlyRevenue: revenueIn(text),
    };
    const key = nameKey(business.v), mail = deal.email.v.match(/[^\s:]+@[^\s]+/)?.[0].toLowerCase();
    const seen = byKey.get(key) ?? (mail ? byKey.get(mail) : undefined);
    if (mail && !byKey.has(mail)) byKey.set(mail, seen ?? deal);
    if (seen && key) { // the same business name or email twice in one month is one deal
      merged++;
      seen.offers.push(...deal.offers); seen.links.push(...deal.links.filter((l) => !seen.links.some((x) => x.url === l.url)));
      seen.status = (["Funded", "Approved", "Pending", "Declined", "Open"] as DealStatus[]).find((s) => s === seen.status || s === deal.status) ?? seen.status;
      seen.approved = Math.max(seen.approved ?? 0, deal.approved ?? 0) || null; seen.requested ??= deal.requested; seen.monthlyRevenue ??= deal.monthlyRevenue;
      return;
    }
    byKey.set(key, deal); deals.push(deal);
  });
  return { deals, headline, merged };
}

function table(sheet: Sheet | undefined) {
  if (!sheet?.rows.length) return [];
  const head = sheet.rows[0].map((h) => h.trim().toLowerCase());
  return sheet.rows.slice(1).map((r, i) => ({ row: i + 1, get: (name: string) => (r[head.indexOf(name.toLowerCase())] ?? "").trim() }));
}

const productOf = (term: string) => (/daily|business day|\bdays?\b|\d+D\b/i.test(term) ? "Daily payment advance" : /week|\d+W\b/i.test(term) ? "Weekly payment advance" : /month|\d+M\b/i.test(term) ? "Monthly payment" : "Term not recorded");

/** Lender commission: a stated dollar amount, or else points × the funded amount. Never guessed. */
export function commissionOf(text: string, amount: number): number | null {
  const stated = text.match(/(?:origination |lender )?commission[^\n$%]{0,25}\$\s?([\d,]+(?:\.\d+)?)/i) ?? text.match(/\$\s?([\d,]+(?:\.\d+)?)\s*(?:lender )?commission/i);
  const pts = text.match(/(\d{1,2}(?:\.\d+)?)\s*(?:pts|points?|pnts)\b/i);
  if (stated) return Number(stated[1].replace(/,/g, ""));
  return pts && Number(pts[1]) <= 25 ? Math.round(amount * Number(pts[1])) / 100 : null;
}

/** The sheet's own rule, written on every monthly tab: "Consolidations Count at 1/2 of Funding Amount". */
export const consolidated = (amount: number, fundedText: string) => { const consolidation = /\bconsolidation\b/i.test(fundedText); return { consolidation, counted: consolidation ? amount / 2 : amount }; };

export function parseFunded(sheet: Sheet | undefined, deals: Deal[]) {
  const funded: Funded[] = [], duplicate: string[] = [], noAmount: string[] = [], seen = new Set<string>();
  for (const r of table(sheet)) {
    const business = r.get("Business / DBA"); if (!business || (!r.get("Lender") && !r.get("Funded date"))) continue; // blank rows and total rows are not deals
    const date = r.get("Funded date").slice(0, 10), amount = money(r.get("Funded amount")), lender = r.get("Lender");
    if (amount === null) { noAmount.push(`${business} (row ${r.row + 1})`); continue; }
    const key = `${nameKey(business)}|${date}|${amount}|${lenderName(lender)}`;
    if (seen.has(key)) { duplicate.push(`${business} · ${date} · $${amount.toLocaleString("en-US")} (row ${r.row + 1})`); continue; }
    seen.add(key);
    const month = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : monthOfTab(r.get("Source worksheet"));
    const deal = deals.find((d) => d.month === month && nameKey(d.business.v) === nameKey(business));
    const term = r.get("Original term"), notes = r.get("Follow-up / notes");
    // the funded line and the commission column of the monthly tab, then the ledger's own notes
    const line = deal ? [...deal.offers.filter((o) => o.state === "Funded").flatMap((o) => [o.approved.v, o.declined.v, o.status.v]), deal.notes].join("\n") : "";
    const psf = `${line}\n${notes}`.match(/\bPSF\b[^\n$]{0,15}\$\s?([\d,]+)/i);
    funded.push({
      id: `funded#${r.row + 1}`, row: r.row, tab: sheet!.title, month, date, business, owner: r.get("Owner"), email: r.get("Email"), phone: r.get("Phone"), lender,
      amount, ...consolidated(amount, `${term}\n${deal ? deal.offers.filter((o) => o.state === "Funded").map((o) => `${o.approved.v}\n${o.status.v}`).join("\n") : ""}`), term, product: productOf(term || line), renewal: /renewal|refi/i.test(`${line.slice(0, 600)} ${term}`), state: r.get("Status"), notes: notes.slice(0, 2000),
      commission: commissionOf(notes, amount) ?? commissionOf(line, amount), psf: psf ? Number(psf[1].replace(/,/g, "")) : null,
    });
  }
  // a copy typed in by the tracking helper has no lender: the same business, month and amount with a lender is the real row
  const real = funded.filter((f) => {
    const copy = !f.lender && funded.some((x) => x !== f && x.lender && x.month === f.month && x.amount === f.amount && nameKey(x.business) === nameKey(f.business));
    if (copy) duplicate.push(`${f.business} · ${f.date} · $${f.amount.toLocaleString("en-US")} (row ${f.row + 1})`);
    return !copy;
  });
  return { funded: real, duplicate, noAmount };
}

export function parseWorkbook(sheets: Sheet[]): StatsData {
  const deals: Deal[] = [], headline: Record<string, number> = {};
  let mergedDeals = 0;
  for (const s of sheets) {
    if (!monthOfTab(s.title)) continue;
    const m = parseMonth(s); deals.push(...m.deals); mergedDeals += m.merged;
    if (m.headline !== null) headline[monthOfTab(s.title)] = m.headline;
  }
  const find = (re: RegExp) => sheets.find((s) => re.test(s.title));
  const ledger = parseFunded(find(/^all funded deals/i), deals);
  // the funded deals list is the record: a merchant with a funding that month is funded, whatever its block says
  for (const f of ledger.funded) { const x = deals.find((d) => d.month === f.month && nameKey(d.business.v) === nameKey(f.business)); if (x) { x.status = "Funded"; x.approved = Math.max(x.approved ?? 0, f.amount); } }
  const notAccepted: NotAccepted[] = table(find(/offer declined/i)).filter((r) => r.get("Business Name")).map((r) => ({ date: r.get("Deal Date"), business: r.get("Business Name"), owner: r.get("Owner"), agent: r.get("Agent"), status: r.get("Status"), offer: r.get("Offer Details").slice(0, 600), notes: r.get("Status / Notes").slice(0, 1200), declineType: r.get("Decline Type"), recovery: r.get("Recovery Status") }));
  const notes: Note[] = table(find(/notes archive/i)).filter((r) => r.get("Business")).map((r) => ({ when: r.get("Archived (ET)"), tab: r.get("Tab"), cell: r.get("Cell"), business: r.get("Business"), text: r.get("Original note text (moved here unchanged before the outline rewrite)").slice(0, 3000) }));
  return { deals, funded: ledger.funded, notAccepted, notes, headline, issues: { duplicateFunded: ledger.duplicate, fundedWithoutAmount: ledger.noAmount, mergedDeals }, readAt: new Date().toISOString() };
}
