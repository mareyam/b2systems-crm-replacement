import { AppError } from "./errors";
import { FOLDERS } from "@/lib/ghl/fields";

/** Settings come from the server environment only; the token never reaches the browser. */
export const ghlConfig = () => ({ token: process.env.GHL_API_TOKEN?.trim() ?? "", locationId: process.env.GHL_LOCATION_ID?.trim() ?? "", from: process.env.GHL_SENDER_EMAIL?.trim() ?? "", senderName: process.env.GHL_SENDER_NAME?.trim() ?? "" });
export const ghlConfigured = () => { const c = ghlConfig(); return !!(c.token && c.locationId && c.from); };

export interface Ghl {
  upsertContact(i: { email: string; name: string; companyName: string; tags: string[]; standard?: Record<string, string>; customFields?: { id: string; field_value: string }[] }): Promise<{ id: string; isNew?: boolean }>;
  sendEmail(i: { contactId: string; to: string; subject: string; html: string; from: string; attachments?: string[] }): Promise<{ conversationId: string; messageId: string }>;
  /** Puts a file in the account's media storage and gives back the link an email can attach. */
  uploadFile(name: string, data: Buffer, mime: string): Promise<{ url: string }>;
  /** What GoHighLevel did with the email after accepting it ("failed" comes with the reason). Unknown when it cannot be read. */
  /** The merchant contact: updated by its saved id, or upserted (GoHighLevel matches on email or phone). Custom fields are given by GHL field id. */
  upsertMerchantContact(i: { id: string; standard: Record<string, string>; customFields: { id: string; field_value: string }[]; tags: string[] }): Promise<{ id: string }>;
  /** The b2system pipeline and the ids of its stages by name, or null when it is not in the account. */
  pipeline(name: string): Promise<{ id: string; stages: Record<string, string> } | null>;
  createOpportunity(i: { pipelineId: string; stageId: string; contactId: string; name: string; value: number | null }): Promise<{ id: string }>;
  /** Changes the name and value only. The stage is never moved, so a deal that has moved on stays where it is. */
  /** The open-or-closed opportunity of this contact in this pipeline, if one exists (so we never create a second). */
  findOpportunity(i: { pipelineId: string; contactId: string }): Promise<{ id: string; name: string }[]>;
  updateOpportunity(id: string, i: { name: string; value: number | null }): Promise<void>;
  /** The names and ids of the contact custom fields in the account. */
  customFieldIds(): Promise<Record<string, string>>;
  /** The emails the other side sent into one conversation (replies), oldest first. */
  inboundEmails(conversationId: string): Promise<{ id: string; from: string; to: string; subject: string; html: string; date: string }[]>;
  /** Writes custom field values onto an existing contact (given by GHL field id). Nothing else on the contact changes. */
  setContactFields(contactId: string, customFields: { id: string; field_value: string }[]): Promise<void>;
  /** Makes a document from the contract template (a draft: nothing is sent). */
  createContract(i: { templateId: string; userId: string; contactId: string; opportunityId: string }): Promise<{ documentId: string }>;
  /** One document as GoHighLevel shows it: its status and who must sign, in which order. */
  contract(documentId: string): Promise<{ id: string; status: string; recipients: { id: string; email: string; order: number; primary: boolean; done: boolean }[] } | null>;
  sendContract(i: { documentId: string; userId: string }): Promise<void>;
  /** Moves an opportunity to another stage of its pipeline. */
  moveOpportunity(id: string, stageId: string): Promise<void>;
  emailStatus(messageId: string): Promise<{ status: string; error: string } | null>;
}

const BASE = "https://services.leadconnectorhq.com";
/** GoHighLevel API v2: contacts and the Conversations email endpoint. `doFetch` can be replaced in tests. */
export function ghlClient(doFetch: typeof fetch = fetch, cfg = ghlConfig()): Ghl {
  if (!cfg.token || !cfg.locationId) throw new AppError("GoHighLevel is not set up. Add GHL_API_TOKEN, GHL_LOCATION_ID and GHL_SENDER_EMAIL to the server settings.", 503);
  const call = async (path: string, body: unknown, version = "2021-07-28", method = "POST") => {
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${cfg.token}`, Version: version, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}): ${String(data?.message ?? data?.error ?? res.statusText).slice(0, 300)}`, 502);
      return data;
    }
  };
  return {
    async upsertContact(i) {
      const extra = Object.fromEntries(Object.entries(i.standard ?? {}).filter(([, v]) => v));
      const d = await call("/contacts/upsert", { locationId: cfg.locationId, email: i.email, name: i.name, companyName: i.companyName, tags: i.tags, ...extra, ...(i.customFields?.length ? { customFields: i.customFields } : {}) });
      const id = d?.contact?.id; if (!id) throw new AppError("GoHighLevel did not return a contact.", 502);
      return { id, isNew: d?.new === true };
    },
    async upsertMerchantContact(i) {
      const body = { ...Object.fromEntries(Object.entries(i.standard).filter(([, v]) => v)), tags: i.tags, customFields: i.customFields };
      if (i.id) { await call(`/contacts/${encodeURIComponent(i.id)}`, body, "2021-07-28", "PUT"); return { id: i.id }; }
      const d = await call("/contacts/upsert", { locationId: cfg.locationId, ...body });
      const id = d?.contact?.id; if (!id) throw new AppError("GoHighLevel did not return a contact.", 502);
      return { id };
    },
    async pipeline(name) {
      const res = await doFetch(`${BASE}/opportunities/pipelines?locationId=${cfg.locationId}`, { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-07-28", Accept: "application/json" } });
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}) when reading pipelines.`, 502);
      const p = ((await res.json())?.pipelines ?? []).find((x: { name: string }) => x.name.trim().toLowerCase() === name.toLowerCase());
      return p ? { id: p.id, stages: Object.fromEntries(p.stages.map((s: { name: string; id: string }) => [s.name, s.id])) } : null;
    },
    async createOpportunity(i) {
      const d = await call("/opportunities/", { pipelineId: i.pipelineId, locationId: cfg.locationId, name: i.name, pipelineStageId: i.stageId, status: "open", contactId: i.contactId, ...(i.value !== null ? { monetaryValue: i.value } : {}) });
      const id = d?.opportunity?.id ?? d?.id; if (!id) throw new AppError("GoHighLevel did not return an opportunity.", 502);
      return { id };
    },
    async findOpportunity(i) {
      const res = await doFetch(`${BASE}/opportunities/search?location_id=${cfg.locationId}&pipeline_id=${i.pipelineId}&contact_id=${i.contactId}&limit=5`, { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-07-28", Accept: "application/json" } });
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}) when looking for the opportunity.`, 502);
      return ((await res.json())?.opportunities ?? []).filter((o: { id?: string }) => o.id).map((o: { id: string; name?: string }) => ({ id: String(o.id), name: String(o.name ?? "") }));
    },
    async updateOpportunity(id, i) { await call(`/opportunities/${encodeURIComponent(id)}`, { name: i.name, ...(i.value !== null ? { monetaryValue: i.value } : {}) }, "2021-07-28", "PUT"); },
    async customFieldIds() {
      // only the fields inside our four folders, so a same-named field elsewhere in the account is never used
      const res = await doFetch(`${BASE}/custom-fields/object-key/contact?locationId=${cfg.locationId}`, { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-07-28", Accept: "application/json" } });
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}) when reading custom fields.`, 502);
      const d = await res.json() as { folders?: { id: string; name: string }[]; fields?: { id: string; name: string; parentId?: string }[] };
      const ours = new Set((d.folders ?? []).filter((f) => FOLDERS.includes(f.name as never)).map((f) => f.id));
      return Object.fromEntries((d.fields ?? []).filter((f) => f.parentId && ours.has(f.parentId)).map((f) => [f.name, f.id]));
    },
    async uploadFile(name, data, mime) {
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array(data)], { type: mime }), name); form.set("hosted", "false"); form.set("locationId", cfg.locationId);
      const res = await doFetch(`${BASE}/medias/upload-file`, { method: "POST", headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-07-28", Accept: "application/json" }, body: form });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.url) throw new AppError(`GoHighLevel did not accept the file ${name} (${res.status}): ${String(d?.message ?? "").slice(0, 200)}`, 502);
      return { url: String(d.url) };
    },
    async sendEmail(i) {
      // POST /conversations/messages needs type, contactId and status; the Conversations API uses version 2021-04-15
      const d = await call("/conversations/messages", { type: "Email", status: "pending", contactId: i.contactId, emailTo: i.to, emailFrom: cfg.senderName ? `${cfg.senderName} <${i.from}>` : i.from, subject: i.subject, html: i.html, ...(i.attachments?.length ? { attachments: i.attachments } : {}) }, "2021-04-15");
      return { conversationId: String(d?.conversationId ?? ""), messageId: String(d?.messageId ?? d?.emailMessageId ?? "") };
    },
    async inboundEmails(conversationId) {
      const head = { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-04-15", Accept: "application/json" } };
      const res = await doFetch(`${BASE}/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`, head);
      if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}) when reading the conversation.`, 502);
      const msgs = ((await res.json())?.messages?.messages ?? []) as { direction?: string; meta?: { email?: { messageIds?: string[] } } }[];
      const ids = [...new Set(msgs.flatMap((m) => m.meta?.email?.messageIds ?? []))], out = [];
      for (const id of ids) {
        const r = await doFetch(`${BASE}/conversations/messages/email/${encodeURIComponent(id)}`, head); if (!r.ok) continue;
        const d = await r.json(), m = d?.emailMessage ?? d;
        if (m?.direction === "inbound") out.push({ id: String(m.id ?? id), from: String(m.from ?? ""), to: [].concat(m.to ?? []).join(", "), subject: String(m.subject ?? ""), html: String(m.body ?? ""), date: String(m.dateAdded ?? "") });
      }
      return out.sort((a, b) => a.date.localeCompare(b.date));
    },
    async setContactFields(contactId, customFields) { await call(`/contacts/${encodeURIComponent(contactId)}`, { customFields }, "2021-07-28", "PUT"); },
    async createContract(i) {
      const d = await call("/proposals/templates/send", { templateId: i.templateId, userId: i.userId, locationId: cfg.locationId, contactId: i.contactId, opportunityId: i.opportunityId, sendDocument: false });
      const id = d?.document?._id ?? d?.documentId; if (!id) throw new AppError("GoHighLevel did not return the contract document.", 502);
      return { documentId: String(id) };
    },
    async contract(documentId) {
      // there is no read-one call for our token, so the list is searched (newest first)
      for (let skip = 0; skip < 100; skip += 20) {
        const res = await doFetch(`${BASE}/proposals/document?locationId=${cfg.locationId}&limit=20&skip=${skip}`, { headers: { Authorization: `Bearer ${cfg.token}`, Version: "2021-07-28", Accept: "application/json" } });
        if (!res.ok) throw new AppError(`GoHighLevel said no (${res.status}) when reading contracts.`, 502);
        const docs = ((await res.json())?.documents ?? []) as { _id: string; status?: string; recipients?: { id: string; email?: string; signingOrder?: number; isPrimary?: boolean; hasCompleted?: boolean }[] }[];
        const d = docs.find((x) => x._id === documentId);
        if (d) return { id: d._id, status: String(d.status ?? ""), recipients: (d.recipients ?? []).map((r) => ({ id: r.id, email: String(r.email ?? ""), order: r.signingOrder ?? 0, primary: !!r.isPrimary, done: !!r.hasCompleted })) };
        if (docs.length < 20) break;
      }
      return null;
    },
    async sendContract(i) { await call("/proposals/document/send", { documentId: i.documentId, sentBy: i.userId, locationId: cfg.locationId }); },
    async moveOpportunity(id, stageId) { await call(`/opportunities/${encodeURIComponent(id)}`, { pipelineStageId: stageId }, "2021-07-28", "PUT"); },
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
