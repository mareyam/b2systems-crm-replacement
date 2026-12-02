import { AppError } from "./errors";

/** Settings come from the server environment only; the token never reaches the browser. */
export const ghlConfig = () => ({ token: process.env.GHL_API_TOKEN?.trim() ?? "", locationId: process.env.GHL_LOCATION_ID?.trim() ?? "", from: process.env.GHL_SENDER_EMAIL?.trim() ?? "", senderName: process.env.GHL_SENDER_NAME?.trim() ?? "" });
export const ghlConfigured = () => { const c = ghlConfig(); return !!(c.token && c.locationId && c.from); };

export interface Ghl {
  upsertContact(i: { email: string; name: string; companyName: string; tags: string[] }): Promise<{ id: string }>;
  sendEmail(i: { contactId: string; to: string; subject: string; html: string; from: string }): Promise<{ conversationId: string; messageId: string }>;
  /** What GoHighLevel did with the email after accepting it ("failed" comes with the reason). Unknown when it cannot be read. */
  emailStatus(messageId: string): Promise<{ status: string; error: string } | null>;
}

const BASE = "https://services.leadconnectorhq.com";
/** GoHighLevel API v2: contacts and the Conversations email endpoint. `doFetch` can be replaced in tests. */
export function ghlClient(doFetch: typeof fetch = fetch, cfg = ghlConfig()): Ghl {
  if (!cfg.token || !cfg.locationId) throw new AppError("GoHighLevel is not set up. Add GHL_API_TOKEN, GHL_LOCATION_ID and GHL_SENDER_EMAIL to the server settings.", 503);
  const call = async (path: string, body: unknown, version = "2021-07-28") => {
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${cfg.token}`, Version: version, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}): ${String(data?.message ?? data?.error ?? res.statusText).slice(0, 300)}`, 502);
      return data;
    }
  };
  return {
    async upsertContact(i) {
      const d = await call("/contacts/upsert", { locationId: cfg.locationId, email: i.email, name: i.name, companyName: i.companyName, tags: i.tags });
      const id = d?.contact?.id; if (!id) throw new AppError("GoHighLevel did not return a contact.", 502);
      return { id };
    },
    async sendEmail(i) {
      // POST /conversations/messages needs type, contactId and status; the Conversations API uses version 2021-04-15
      const d = await call("/conversations/messages", { type: "Email", status: "pending", contactId: i.contactId, emailTo: i.to, emailFrom: cfg.senderName ? `${cfg.senderName} <${i.from}>` : i.from, subject: i.subject, html: i.html }, "2021-04-15");
      return { conversationId: String(d?.conversationId ?? ""), messageId: String(d?.messageId ?? d?.emailMessageId ?? "") };
    },
    async emailStatus(messageId) {
      if (!messageId) return null;
      try {
        const res = await doFetch(`${BASE}/conversations/messages/email/${encodeURIComponent(messageId)}`, { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-04-15", Accept: "application/json" } });
        if (!res.ok) return null;
        const d = await res.json(), m = d?.emailMessage ?? d;
        return { status: String(m?.status ?? ""), error: String(m?.error ?? "") };
      } catch { return null; }
    },
  };
}
