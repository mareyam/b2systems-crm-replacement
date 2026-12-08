import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { saveMails, type Mail } from "@/lib/server/inbox";

const mail = (x: Partial<Mail>): Mail => ({ id: "1", from: "deals@funder.com", to: ["owner@shop.com"], cc: ["us@ours.com"], subject: "Your contract", text: "Please sign.", date: "2026-12-08T10:00:00Z", files: ["contract.pdf"], ...x });

describe("CC inbox", () => {
  it("saves only emails that belong to one submission, once", async () => {
    const r = new Repository(localSheetsClient(null), 0);
    await r.setupSchema();
    await r.create("Merchants", [{ merchant_id: "M", legal_name: "Shop LLC", email: "owner@shop.com" }]);
    await r.create("Lender_Submissions", [{ submission_id: "S", merchant_id: "M", deal_id: "D", lender_key: "F", lender_name: "Funder", funder_email: "submissions@funder.com" }]);
    const mails = [mail({}), mail({ id: "2", from: "owner@shop.com", to: ["deals@funder.com"], subject: "Signed" }), mail({ id: "3", from: "a@other.com", subject: "Shop LLC" }), mail({ id: "4", to: ["someone@else.com"] })];
    expect(await saveMails(r, mails, ["us@ours.com"])).toBe(2);
    expect(await saveMails(r, mails, ["us@ours.com"])).toBe(0);
    const saved = await r.list("Emails");
    expect(saved.map((e) => [e.deal_id, e.from_name])).toEqual([["D", "Funder"], ["D", "Shop LLC"]]);
    expect(saved[0].body_text).toContain("Attached: contract.pdf");
  });
});

describe("our own emails", () => {
  it("are kept only when they continue a saved thread", async () => {
    const { threadOf } = await import("@/lib/server/inbox");
    const list = [{ submission_id: "S", funderEmails: ["f@x.com"], merchantEmails: [] }] as never;
    const saved = [{ submission_id: "S", subject: "Funding request: Shop", email_date: "2026-12-01" }];
    const mail = { to: ["f@x.com"], cc: [], subject: "Re: Funding request: Shop", date: "2026-12-02" } as never;
    expect(threadOf(mail, list, saved)).not.toBeNull();
    expect(threadOf({ ...(mail as object), subject: "Meeting confirmation" } as never, list, saved)).toBeNull();
    expect(threadOf({ ...(mail as object), date: "2026-06-01" } as never, list, saved)).toBeNull();
  });
});
