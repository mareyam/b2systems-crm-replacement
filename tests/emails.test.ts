import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { columns } from "@/lib/google-sheets/schema";
import { backfillOutreach, recordOutreachEmail } from "@/lib/server/emails";

const row = (tab: Parameters<typeof columns>[0], v: Record<string, string>) => columns(tab).map((c) => v[c] ?? "");
const book = () => ({
  Merchants: [columns("Merchants"), row("Merchants", { merchant_id: "M1", legal_name: "ACME LLC" })], Deals: [columns("Deals"), row("Deals", { deal_id: "D1", merchant_id: "M1" })],
  Emails: [columns("Emails")], Lender_Submissions: [columns("Lender_Submissions")],
  Lender_Outreach: [columns("Lender_Outreach"), row("Lender_Outreach", { outreach_id: "O1", merchant_id: "M1", deal_id: "D1", lender_key: "L1", lender_name: "Lender One", to_email: "a@l.com", subject: "Hi", body: "Body", status: "sent", ghl_message_id: "GM1", ghl_conversation_id: "C1", sent_at: "2026-12-01T10:00:00Z" })],
});
describe("emails", () => {
  it("links an email to merchant, deal, lender and submission, once", async () => {
    const repo = new Repository(localSheetsClient(null, book()), 0);
    expect(await backfillOutreach(repo, "me@b.com")).toBe(1);
    expect(await backfillOutreach(repo, "me@b.com")).toBe(0);
    const [e] = await repo.list("Emails");
    expect(e).toMatchObject({ merchant_name: "ACME LLC", lender_name: "Lender One", deal_id: "D1", direction: "sent", status: "sent", thread_id: "C1", provider_message_id: "GM1" });
    expect(e.submission_id).toMatch(/^SUB-/);
    expect(await repo.list("Lender_Submissions")).toHaveLength(1);
  });
  it("saves a failed email as failed", async () => {
    const repo = new Repository(localSheetsClient(null, book()), 0);
    await recordOutreachEmail(repo, { outreach_id: "O2", merchant_id: "M1", deal_id: "D1", lender_key: "L1", lender_name: "Lender One", to_email: "a@l.com", subject: "S", body: "B", status: "failed", ghl_conversation_id: "", ghl_message_id: "", sent_by: "x", sent_at: "2026-12-01T11:00:00Z", error: "expired" }, "me@b.com");
    expect((await repo.list("Emails"))[0]).toMatchObject({ status: "failed", error: "expired" });
    expect(await repo.list("Lender_Submissions")).toHaveLength(1);
  });
});
