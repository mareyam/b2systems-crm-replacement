import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { dropCopies, labelEmails } from "@/lib/server/email-ai";

describe("AI email reading", () => {
  it("keeps one row of an email saved twice", async () => {
    const r = new Repository(localSheetsClient(null), 0); await r.setupSchema();
    await r.create("Emails", [{ email_id: "A", created_at: "1" }]);
    await r.create("Emails", [{ email_id: "B", created_at: "1" }]);
    await r.update("Emails", [{ id: "B", set: { email_id: "A", created_at: "2", cc: "us@x.com" } }]);
    expect(await dropCopies(r)).toBe(1);
    expect((await r.list("Emails")).map((e) => e.cc)).toEqual(["us@x.com"]);
  });
  it("labels each received email once", async () => {
    const r = new Repository(localSheetsClient(null), 0); await r.setupSchema();
    await r.create("Emails", [{ email_id: "E1", direction: "received", body_text: "We can offer 50k" }, { email_id: "E2", direction: "sent" }]);
    const read = async () => ({ submission_id: "", type: "offer" as const, summary: "Funder offers 50k." });
    expect(await labelEmails(r, read)).toBe(1);
    expect(await labelEmails(r, read)).toBe(0);
    expect((await r.get("Emails", "E1"))?.ai_type).toBe("offer");
  });
});
