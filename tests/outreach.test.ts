import { describe, expect, it, beforeEach } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { buildEmail, extractEmails, extractUrls, hasPlaceholder, toHtml, validEmail, type EmailContext } from "@/lib/outreach/template";
import { ghlClient, type Ghl } from "@/lib/server/ghl";
import { sendOutreach } from "@/lib/server/outreach";
import { parseCriteria } from "@/lib/lenders/import-criteria";

const ctx: EmailContext = { legalName: "MD LUNT CONSULTING LLC", tradeName: "MD Lunt", industry: "Professional Services", city: "San Jose", state: "CA", tibYears: 4.5, owner: "Maris Lunt", creditScore: "690",
  months: ["2026-08", "2026-09", "2026-10"], monthlyRevenue: 23486.85, avgDailyBalance: 7549.26, nsfCount: 0, negativeDays: 0,
  positions: [{ name: "EXPANSIONCAP", payment: 840, frequency: "weekly", monthly: 3640 }], senderName: "" };

describe("email template", () => {
  it("lists the merchant, the statements and the existing loans, and leaves what we do not know for the sender", () => {
    const e = buildEmail(ctx, "Kapitus");
    expect(e.subject).toBe("Funding request: MD LUNT CONSULTING LLC (Professional Services, CA)");
    for (const s of ["Hi Kapitus team", "Business: MD LUNT CONSULTING LLC (DBA MD Lunt)", "Time in business: 4.5 years", "Credit score: 690", "3 months: August 2026 to October 2026", "Average monthly revenue: $23,486.85", "Average daily balance: $7,549.26", "EXPANSIONCAP: $840.00 weekly, about $3,640.00 a month"]) expect(e.body).toContain(s);
    expect(hasPlaceholder(e.body)).toBe(true); // amount, purpose and the sender's name still have to be filled in
  });
  it("leaves out facts it does not have instead of printing blanks", () => {
    const e = buildEmail({ ...ctx, tibYears: null, creditScore: "", positions: [], monthlyRevenue: null, senderName: "Maryam" }, "X");
    expect(e.body).not.toContain("Time in business"); expect(e.body).not.toContain("Credit score"); expect(e.body).not.toContain("Average monthly revenue");
    expect(e.body).toContain("No existing loans or advances found"); expect(e.body.trim().endsWith("Maryam")).toBe(true);
  });
  it("finds email addresses and portals in free text", () => {
    expect(extractEmails("submissions@kapitus.com\nTeam Byler: bbyler@kapitus.com / Bbyler@kapitus.com.")).toEqual(["submissions@kapitus.com", "bbyler@kapitus.com"]);
    expect(extractUrls("https://partner.ideafinancial.com/sign-in then call")).toEqual(["https://partner.ideafinancial.com/sign-in"]);
    expect(validEmail("a@b.co")).toBe(true); expect(validEmail("not an email")).toBe(false);
    expect(toHtml("a < b\n\nc")).toBe("<div>a &lt; b</div><br><div>c</div>");
  });
  it("reads each lender's submission email from the criteria sheet", () => {
    const g = [[null, "Alpha (1)", "Beta"], ["APPLICATION SUBMISSION", "PORTAL", "deals@beta.com"], ["", "https://partner.alpha.com/sign-in", ""], ["MONTHLY GROSS REVENUE", 1, 2]];
    const [a, b] = parseCriteria(g).lenders;
    expect(extractEmails(b.submission_info ?? "")).toEqual(["deals@beta.com"]);
    expect(extractUrls(a.submission_info ?? "")).toEqual(["https://partner.alpha.com/sign-in"]);
  });
});

describe("GoHighLevel client", () => {
  it("creates the contact and sends the email with the right fields", async () => {
    const calls: { url: string; body: Record<string, unknown>; auth: string; version: string }[] = [];
    const f = (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)), auth: String((init.headers as Record<string, string>).Authorization), version: String((init.headers as Record<string, string>).Version) }); return new Response(JSON.stringify(url.endsWith("/contacts/upsert") ? { contact: { id: "C1" } } : { conversationId: "V1", messageId: "M1" }), { status: 200 }); }) as unknown as typeof fetch;
    const g = ghlClient(f, { token: "T", locationId: "L", from: "me@x.com", senderName: "Maryam" });
    const c = await g.upsertContact({ email: "a@b.com", name: "Kapitus", companyName: "Kapitus", tags: ["Lender"] });
    const s = await g.sendEmail({ contactId: c.id, to: "a@b.com", subject: "S", html: "<div>x</div>", from: "me@x.com" });
    expect(s).toEqual({ conversationId: "V1", messageId: "M1" });
    expect(calls[0].body).toMatchObject({ locationId: "L", email: "a@b.com", tags: ["Lender"] });
    expect(calls[1].body).toMatchObject({ type: "Email", status: "pending", contactId: "C1", emailTo: "a@b.com", emailFrom: "Maryam <me@x.com>", subject: "S" });
    expect(calls[1].auth).toBe("Bearer T"); expect(calls[1].version).toBe("2021-04-15"); expect(calls[0].version).toBe("2021-07-28");
  });
  it("turns a refusal into a clear error", async () => {
    const f = (async () => new Response(JSON.stringify({ message: "Invalid token" }), { status: 401 })) as unknown as typeof fetch;
    await expect(ghlClient(f, { token: "T", locationId: "L", from: "", senderName: "" }).upsertContact({ email: "a@b.com", name: "n", companyName: "n", tags: [] })).rejects.toThrow(/401.*Invalid token/);
    expect(() => ghlClient(fetch, { token: "", locationId: "", from: "", senderName: "" })).toThrow(/not set up/);
  });
});

describe("sending to a lender", () => {
  let repo: Repository; const sent: unknown[] = [];
  const fake = (fail = false, after: { status: string; error: string } | null = { status: "sent", error: "" }): Ghl => ({ upsertMerchantContact: async () => ({ id: "MC1" }), findOpportunity: async () => [], inboundEmails: async () => [], createContract: async () => ({ documentId: "D" }), setContactFields: async () => undefined, contract: async () => null, sendContract: async () => undefined, moveOpportunity: async () => undefined, pipeline: async () => null, createOpportunity: async () => ({ id: "O1" }), updateOpportunity: async () => undefined, customFieldIds: async () => ({}), emailStatus: async () => after, upsertContact: async (i) => { if (fail) throw new Error("GoHighLevel said no (401): bad token"); sent.push(["contact", i.email, i.tags]); return { id: "C9" }; }, uploadFile: async (n) => ({ url: `https://files.example/${n}` }), sendEmail: async (i) => { sent.push(["email", i.to, i.subject]); return { conversationId: "V9", messageId: "M9" }; } });
  const input = { dealId: "D1", lenderKey: "FND-KAPITUS", lenderName: "Kapitus", group: "b2" as const, to: "deals@kapitus.com", subject: "Funding request", body: "Hello\nAll good", actor: "tester" };
  beforeEach(async () => { repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema(); sent.length = 0; await repo.create("Merchants", [{ merchant_id: "M1", legal_name: "ACME LLC", created_at: "", updated_at: "" }]); await repo.create("Applicants", [{ applicant_id: "A1", merchant_id: "M1", first_name: "Sam", last_name: "Lee", email: "sam@acme.com", role: "Owner", ownership_pct: "100", created_at: "", updated_at: "" }]); await repo.create("Deals", [{ deal_id: "D1", merchant_id: "M1", status: "processing", created_at: "", updated_at: "" }]); });

  it("sends once, records it, and refuses an accidental second send", async () => {
    const r = await sendOutreach(repo, fake(), "me@x.com", input);
    expect(r.status).toBe("sent"); expect(sent).toEqual([["contact", "deals@kapitus.com", ["Lender"]], ["email", "deals@kapitus.com", "Funding request"]]);
    expect(await repo.find("Lender_Outreach", { deal_id: "D1" })).toMatchObject([{ status: "sent", ghl_conversation_id: "V9", lender_name: "Kapitus", to_email: "deals@kapitus.com" }]);
    await expect(sendOutreach(repo, fake(), "me@x.com", input)).rejects.toThrow(/already sent/);
    await sendOutreach(repo, fake(), "me@x.com", { ...input, resend: true });
    expect(await repo.find("Lender_Outreach", { deal_id: "D1" })).toHaveLength(2);
  });
  it("blocks a bad address, an empty message and unfilled [brackets] before anything is sent", async () => {
    await expect(sendOutreach(repo, fake(), "me@x.com", { ...input, to: "nope" })).rejects.toThrow(/valid email/);
    await expect(sendOutreach(repo, fake(), "me@x.com", { ...input, body: "  " })).rejects.toThrow(/cannot be empty/);
    await expect(sendOutreach(repo, fake(), "me@x.com", { ...input, body: "Amount: [add amount]" })).rejects.toThrow(/bracketed/);
    expect(sent).toEqual([]);
  });
  it("records a failed attempt and tells the person", async () => {
    await expect(sendOutreach(repo, fake(true), "me@x.com", input)).rejects.toThrow(/bad token/);
    expect(await repo.find("Lender_Outreach", { deal_id: "D1" })).toMatchObject([{ status: "failed", error: expect.stringContaining("bad token") }]);
    await sendOutreach(repo, fake(), "me@x.com", input); // a failed try does not block a retry
  });
  it("attaches every bank statement of the deal, each file once, and sends nothing if one cannot be attached", async () => {
    await repo.create("Statements", [
      { statement_id: "S1", deal_id: "D1", pdf_filename: "jan.pdf", drive_file_id: "f1", file_sha256: "aa" }, { statement_id: "S2", deal_id: "D1", pdf_filename: "feb.pdf", drive_file_id: "f2", file_sha256: "bb" },
      { statement_id: "S3", deal_id: "D1", pdf_filename: "feb copy.pdf", drive_file_id: "f3", file_sha256: "bb" }, { statement_id: "S4", deal_id: "OTHER", pdf_filename: "other.pdf", drive_file_id: "f4", file_sha256: "cc" }] as never);
    const store = { put: async () => ({ id: "", link: "" }), get: async (id: string) => Buffer.from(id) };
    const mails: { attachments?: string[] }[] = [], g = { ...fake(), sendEmail: async (i: { attachments?: string[] }) => { mails.push(i); return { conversationId: "V9", messageId: "M9" }; } } as Ghl;
    await sendOutreach(repo, g, "me@x.com", input, store);
    expect(mails[0].attachments).toEqual(["https://files.example/jan.pdf", "https://files.example/feb.pdf"]);
    expect(await repo.find("Email_Attachments", {})).toHaveLength(2);
    const broken = { ...g, uploadFile: async () => { throw new Error("no space"); } } as Ghl;
    await expect(sendOutreach(repo, broken, "me@x.com", { ...input, resend: true }, store)).rejects.toThrow(/NOT sent.*jan\.pdf/);
    expect(mails).toHaveLength(1);
  });
  it("does not call an email sent when GoHighLevel fails it afterwards", async () => {
    await expect(sendOutreach(repo, fake(false, { status: "failed", error: "Configured email service is expired" }), "me@x.com", input)).rejects.toThrow(/could not send.*email service is expired/);
    expect(await repo.find("Lender_Outreach", { deal_id: "D1" })).toMatchObject([{ status: "failed", error: expect.stringContaining("expired") }]);
    const ok = await sendOutreach(repo, fake(false, null), "me@x.com", input); // status unreadable: it was accepted, so it is recorded as sent
    expect(ok.status).toBe("sent");
  });
});

describe("fields typed at the top of the pop-up", () => {
  it("fill the email automatically and clear the brackets", () => {
    const empty = buildEmail(ctx, "Kapitus"), full = buildEmail(ctx, "Kapitus", { name: "Maryam", amount: "$150,000", purpose: "Equipment" });
    expect(hasPlaceholder(empty.body)).toBe(true);
    expect(full.body).toContain("Amount requested: $150,000"); expect(full.body).toContain("Use of funds: Equipment"); expect(full.body.trim().endsWith("Maryam")).toBe(true);
    expect(hasPlaceholder(full.body)).toBe(false);
    expect(buildEmail(ctx, "K", { amount: "  " }).body).toContain("[add amount]");
  });
});
