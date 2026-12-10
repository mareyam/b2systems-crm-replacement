import { syncPipeline } from "./pipeline";
import { syncDealSubmissions } from "./ghl-submission";
import type { DataStore } from "@/lib/data/store";
import { stableId } from "@/lib/ids";
import { toHtml } from "@/lib/outreach/template";
import { oneAtATime, replyOnly } from "./emails";
import { applyEmails } from "./board";
import { readDecisions } from "./decisions";
import { dropCopies, labelEmails, openaiReader, type Reader } from "./email-ai";

/** Reads funder and merchant emails (including ones that CC us) from GoHighLevel conversations. Only emails that belong to one of our submissions are saved; the rest are ignored. */
export interface Mail { id: string; from: string; to: string[]; cc: string[]; subject: string; text: string; date: string; files: string[]; conversation?: string }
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

const involved = (mail: Mail, list: Candidate[], own: string[]) => {
  const people = [mail.from, ...mail.to, ...mail.cc].map(low).filter((p) => !own.includes(p));
  return list.filter((c) => [...c.funderEmails, ...c.merchantEmails].some((a) => people.includes(low(a))));
};
/** Mail the AI could not place, so it is not asked again on every page load. */
const unplaced = new Set<string>();

async function candidates(repo: DataStore): Promise<Candidate[]> {
  const [subs, merchants, applicants, outreach] = await repo.listMany(["Lender_Submissions", "Merchants", "Applicants", "Lender_Outreach"]);
  return subs.map((s) => {
    const m = merchants.find((x) => x.merchant_id === s.merchant_id);
    return { submission_id: s.submission_id, merchant_id: s.merchant_id, deal_id: s.deal_id, lender_key: s.lender_key, lender_name: s.lender_name, merchant_name: m?.legal_name ?? "",
      funderEmails: [s.funder_email, ...outreach.filter((o) => o.deal_id === s.deal_id && o.lender_key === s.lender_key && o.status === "sent").map((o) => o.to_email)].filter(Boolean),
      merchantEmails: [m?.email ?? "", ...applicants.filter((a) => a.merchant_id === s.merchant_id).map((a) => a.email)].filter(Boolean) };
  });
}

const bare = (v: string) => v.replace(/^\s*((re|fwd?):\s*)+/i, "").trim().toLowerCase();
export function threadOf(mail: Mail, list: Candidate[], saved: Record<string, string>[]): Candidate | null {
  const to = [...mail.to, ...mail.cc].map(low);
  const fit = list.filter((c) => [...c.funderEmails, ...c.merchantEmails].some((a) => to.includes(low(a)))
    && saved.some((e) => e.submission_id === c.submission_id && bare(e.subject) === bare(mail.subject) && Date.parse(mail.date) >= Date.parse(e.email_date)));
  return fit.length === 1 ? fit[0] : null;
}

export async function saveMails(repo: DataStore, mails: Mail[], ownAddresses: string[], read?: Reader) {
  const list = await candidates(repo), own = ownAddresses.map(low);
  const saved = await repo.list("Emails"), sent = saved.filter((e) => e.direction === "sent");
  const known = new Set(saved.map((e) => e.provider_message_id));
  let added = 0;
  for (const mail of mails) {
    if (known.has(mail.id)) continue;
    // our own emails are kept too, unless the app already saved them when it sent them
    const ours = own.includes(low(mail.from));
    if (ours && sent.some((e) => e.subject === mail.subject && mail.to.map(low).includes(low(e.to_email)) && Math.abs(Date.parse(e.email_date) - Date.parse(mail.date)) < 10 * 60_000)) continue;
    // Ours are only kept when they continue a thread already saved for that funder or merchant: same subject, same person,
    // and after the submission started. A name in the text is not enough (marketing mail carries names too).
    let c = ours ? threadOf(mail, list, saved) : matchEmail(mail, list, own);
    // the rules could not tell: let the AI choose, only among submissions of the people on this email
    const near = ours || c || !read || unplaced.has(mail.id) ? [] : involved(mail, list, own);
    if (near.length) {
      const picked = await read!(mail, near).catch((e) => { console.error("AI email reading failed", e instanceof Error ? e.message : e); return null; });
      c = near.find((x) => x.submission_id === picked?.submission_id) ?? null;
      if (picked && !c) unplaced.add(mail.id);
    }
    if (!c) continue;
    // mail written before we first sent this submission belongs to something older
    const first = sent.filter((e) => e.submission_id === c!.submission_id).map((e) => Date.parse(e.email_date)).sort((a, b) => a - b)[0];
    if (first && Date.parse(mail.date) < first) continue;
    const now = new Date().toISOString(), text = [mail.text.trim().slice(0, 20000), mail.files.length ? `Attached: ${mail.files.join(", ")}` : ""].filter(Boolean).join("\n\n");
    const n = await repo.create("Emails", [{ email_id: stableId("EML", "in", mail.id), thread_id: mail.conversation || `cc-${c.submission_id}`, direction: ours ? "sent" : "received", status: ours ? "sent" : "received", from_name: ours ? "" : c.merchantEmails.map(low).includes(low(mail.from)) ? c.merchant_name : c.lender_name, from_email: mail.from, to_name: "", to_email: mail.to.join(", "), cc: mail.cc.join(", "), bcc: "", subject: mail.subject, body_text: text, body_html: toHtml(text),
      email_date: mail.date, merchant_id: c.merchant_id, merchant_name: c.merchant_name, lender_key: c.lender_key, lender_name: c.lender_name, deal_id: c.deal_id, deal_name: `${c.merchant_name} · ${c.deal_id}`, submission_id: c.submission_id,
      provider: "ghl", provider_message_id: mail.id, provider_conversation_id: mail.conversation ?? "", in_reply_to: "", error: "", created_by: "ghl-conversation", created_at: now, updated_at: now }]);
    added += n;
  }
  return added;
}

export const inboxConfigured = () => Boolean(process.env.GHL_API_TOKEN && process.env.GHL_LOCATION_ID);

/** Inbound emails in the conversations of the funder and merchant contacts of our submissions. Read only. */
async function readConversations(repo: DataStore): Promise<Mail[]> {
  const subs = await repo.list("Lender_Submissions"), loc = process.env.GHL_LOCATION_ID!;
  const get = async (path: string) => {
    const r = await fetch(`https://services.leadconnectorhq.com${path}`, { headers: { Authorization: `Bearer ${process.env.GHL_API_TOKEN}`, Version: "2021-04-15", Accept: "application/json" } });
    if (!r.ok) throw new Error(`GoHighLevel said no (${r.status}) when reading conversations.`);
    return r.json();
  };
  const contacts = [...new Set(subs.flatMap((s) => [s.ghl_funder_contact_id, s.ghl_merchant_contact_id]).filter(Boolean))];
  const known = new Set((await repo.list("Emails")).map((e) => e.provider_message_id)), out: Mail[] = [];
  const all = (v: unknown) => ([] as string[]).concat((v as string | string[]) ?? []).flatMap((x) => String(x).match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? []);
  for (const contact of contacts) {
    for (const c of (await get(`/conversations/search?locationId=${loc}&contactId=${contact}`)).conversations ?? []) {
      const messages = (await get(`/conversations/${c.id}/messages?limit=50`)).messages?.messages ?? [];
      for (const id of new Set<string>(messages.flatMap((m: { meta?: { email?: { messageIds?: string[] } } }) => m.meta?.email?.messageIds ?? []))) {
        if (known.has(id)) continue;
        const d = await get(`/conversations/messages/email/${id}`), m = d.emailMessage ?? d;
        if (m?.direction !== "inbound" && m?.direction !== "outbound") continue;
        out.push({ id: String(m.id ?? id), from: all(m.from)[0] ?? "", to: all(m.to), cc: all(m.cc), subject: String(m.subject ?? ""), text: replyOnly(String(m.body ?? "")), conversation: String(c.id), date: String(m.dateAdded ?? ""), files: all([]).concat((m.attachments ?? []).map((a: unknown) => String(typeof a === "string" ? a : (a as { name?: string }).name ?? "file").split("/").pop()!)) });
      }
    }
  }
  return out;
}

/** Every address that means "us" (info@ and maryam@ are the same): INBOX_EMAIL may list several, separated by commas. */
const ownAddresses = () => `${process.env.INBOX_EMAIL ?? ""},${process.env.GHL_SENDER_EMAIL ?? ""}`.split(",").map((a) => a.trim()).filter(Boolean);

let running: Promise<number> | null = null, lastRun = 0;
/** One check at a time, not more than once a minute. */
export function syncInboxOnce(repo: DataStore): Promise<number> {
  if (running) return running;
  if (!inboxConfigured() || Date.now() - lastRun < 60_000) return Promise.resolve(0);
  running = oneAtATime(() => readConversations(repo).then(async (m) => {
    const read = process.env.OPENAI_API_KEY ? openaiReader : undefined, added = await saveMails(repo, m, ownAddresses(), read);
    await dropCopies(repo);
    if (read) {
      await labelEmails(repo, read); await applyEmails(repo);
      // a decline, a funding or a first reply also moves the GoHighLevel pipeline
      if ((await readDecisions(repo)) || added) for (const id of new Set((await repo.list("Lender_Submissions")).map((s) => s.deal_id))) { await syncDealSubmissions(repo, id); await syncPipeline(repo, id); }
    }
    return added;
  })).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}
