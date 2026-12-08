import { simpleParser } from "mailparser";
import type { DataStore } from "@/lib/data/store";
import { stableId } from "@/lib/ids";
import { toHtml } from "@/lib/outreach/template";

/** Reads the mailbox that funders and merchants CC. Only emails that belong to one of our submissions are saved; the rest are ignored. */
export interface Mail { id: string; from: string; to: string[]; cc: string[]; subject: string; text: string; date: string; files: string[] }
export interface Candidate { submission_id: string; merchant_id: string; deal_id: string; lender_key: string; lender_name: string; merchant_name: string; funderEmails: string[]; merchantEmails: string[] }

const PUBLIC = new Set(["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "aol.com", "icloud.com", "live.com", "proton.me", "protonmail.com"]);
const low = (s: string) => s.trim().toLowerCase();
const domain = (a: string) => low(a).split("@")[1] ?? "";

/** The one submission an email belongs to, or null when none or more than one fits. The subject alone never decides. */
export function matchEmail(mail: Mail, list: Candidate[], own: string[] = []): Candidate | null {
  const people = [mail.from, ...mail.to, ...mail.cc].map(low).filter((p) => !own.includes(p)), words = `${mail.subject}\n${mail.text}`.toLowerCase();
  const funder = (c: Candidate) => c.funderEmails.some((f) => people.some((p) => p === low(f) || (!PUBLIC.has(domain(f)) && domain(p) === domain(f))));
  const byEmail = (c: Candidate) => c.merchantEmails.some((m) => m && people.includes(low(m)));
  const byName = (c: Candidate) => c.merchant_name.length > 4 && words.includes(low(c.merchant_name));
  const fit = list.filter((c) => funder(c) && (byEmail(c) || byName(c)));
  return fit.length === 1 ? fit[0] : null;
}

async function candidates(repo: DataStore): Promise<Candidate[]> {
  const [subs, merchants, applicants, outreach] = await repo.listMany(["Lender_Submissions", "Merchants", "Applicants", "Lender_Outreach"]);
  return subs.map((s) => {
    const m = merchants.find((x) => x.merchant_id === s.merchant_id);
    return { submission_id: s.submission_id, merchant_id: s.merchant_id, deal_id: s.deal_id, lender_key: s.lender_key, lender_name: s.lender_name, merchant_name: m?.legal_name ?? "",
      funderEmails: [s.funder_email, ...outreach.filter((o) => o.deal_id === s.deal_id && o.lender_key === s.lender_key && o.status === "sent").map((o) => o.to_email)].filter(Boolean),
      merchantEmails: [m?.email ?? "", ...applicants.filter((a) => a.merchant_id === s.merchant_id).map((a) => a.email)].filter(Boolean) };
  });
}

export async function saveMails(repo: DataStore, mails: Mail[], ownAddresses: string[]) {
  const list = await candidates(repo), own = ownAddresses.map(low);
  let added = 0;
  for (const mail of mails) {
    if (own.includes(low(mail.from))) continue;
    const c = matchEmail(mail, list, own);
    if (!c) continue;
    const now = new Date().toISOString(), text = [mail.text.trim().slice(0, 20000), mail.files.length ? `Attached: ${mail.files.join(", ")}` : ""].filter(Boolean).join("\n\n");
    const n = await repo.create("Emails", [{ email_id: stableId("EML", "cc", mail.id), thread_id: `cc-${c.submission_id}`, direction: "received", status: "received", from_name: c.merchantEmails.map(low).includes(low(mail.from)) ? c.merchant_name : c.lender_name, from_email: mail.from, to_name: "", to_email: mail.to.join(", "), cc: mail.cc.join(", "), bcc: "", subject: mail.subject, body_text: text, body_html: toHtml(text),
      email_date: mail.date, merchant_id: c.merchant_id, merchant_name: c.merchant_name, lender_key: c.lender_key, lender_name: c.lender_name, deal_id: c.deal_id, deal_name: `${c.merchant_name} · ${c.deal_id}`, submission_id: c.submission_id,
      provider: "inbox", provider_message_id: mail.id, provider_conversation_id: "", in_reply_to: "", error: "", created_by: "inbox", created_at: now, updated_at: now }]);
    added += n;
  }
  return added;
}

export const inboxConfigured = () => Boolean(process.env.INBOX_EMAIL && process.env.INBOX_REFRESH_TOKEN && process.env.GOOGLE_OAUTH_CLIENT_ID);

/** The last 30 days of the inbox through the Gmail API with read-only permission: it cannot send, change or delete anything. */
async function readInbox(): Promise<Mail[]> {
  const token = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!, refresh_token: process.env.INBOX_REFRESH_TOKEN!, grant_type: "refresh_token" }) }).then((r) => r.json());
  if (!token.access_token) throw new Error(`Google sign-in for the inbox failed: ${token.error ?? "no token"}`);
  const get = async (path: string) => { const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { Authorization: `Bearer ${token.access_token}` } }); const j = await r.json(); if (!r.ok) throw new Error(`Gmail said no (${r.status}): ${j.error?.message ?? ""}`); return j; };
  const list = await get("messages?maxResults=100&q=" + encodeURIComponent("newer_than:30d in:inbox"));
  const out: Mail[] = [];
  for (const { id } of (list.messages ?? []) as { id: string }[]) {
    const p = await simpleParser(Buffer.from((await get(`messages/${id}?format=raw`)).raw, "base64url"));
    const addresses = (v: unknown) => [v ?? []].flat().flatMap((a: any) => a.value ?? []).map((a: any) => a.address ?? "").filter(Boolean) as string[];
    out.push({ id: p.messageId || id, from: addresses(p.from)[0] ?? "", to: addresses(p.to), cc: addresses(p.cc), subject: p.subject ?? "", text: p.text ?? "", date: (p.date ?? new Date()).toISOString(), files: p.attachments.map((a) => a.filename ?? "file") });
  }
  return out;
}

let running: Promise<number> | null = null, lastRun = 0;
/** One check at a time, not more than once a minute. */
export function syncInboxOnce(repo: DataStore): Promise<number> {
  if (running) return running;
  if (!inboxConfigured() || Date.now() - lastRun < 60_000) return Promise.resolve(0);
  running = readInbox().then((m) => saveMails(repo, m, [process.env.INBOX_EMAIL!, process.env.GHL_SENDER_EMAIL ?? ""])).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}
