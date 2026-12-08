import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { readDecisions, type Decision } from "@/lib/server/decisions";
import { summarise, written } from "@/lib/submissions/model";

const blank: Decision = { kind: "offer", sure: true, offer_amount: "", factor_rate: "", term: "", frequency: "", payment: "", funded_amount: "", decline_reason: "", next_action: "", summary: "s" };

describe("lender submissions", () => {
  it("keeps only numbers that are written in the email", () => {
    expect(written("$30,000", "we can do 30k at 1.45")).toBe(true);
    expect(written("1.45", "we can do 30k at 1.45")).toBe(true);
    expect(written("35000", "we can do 30k at 1.45")).toBe(false);
  });
  it("records one entry per email, drops invented values, and holds unclear ones", async () => {
    const r = new Repository(localSheetsClient(null), 0); await r.setupSchema();
    await r.create("Emails", [{ email_id: "E1", direction: "received", submission_id: "S", from_email: "f@x.com", body_text: "We offer $30,000", email_date: "2026-12-01" }]);
    const read = async () => ({ ...blank, offer_amount: "$30,000", factor_rate: "1.49" });
    expect(await readDecisions(r, read)).toBe(1);
    expect(await readDecisions(r, read)).toBe(0);
    const sum = summarise({ submission_id: "S", email_sent_date: "x" }, await r.list("Submission_Events"));
    expect(sum.status).toBe("Offer received");
    expect(sum.values).toEqual({ offer_amount: "$30,000" });
    const held = summarise({ submission_id: "S", email_sent_date: "x" }, [{ event_id: "a", submission_id: "S", kind: "declined", review_status: "needs review" }]);
    expect(held.status).toBe("Submitted");
  });
  it("never lets an email replace what a person typed", () => {
    const e = (id: string, source: string, date: string, v: string) => ({ event_id: id, submission_id: "S", kind: "offer", source, event_date: date, review_status: "auto", data_json: JSON.stringify({ offer_amount: v }) });
    expect(summarise({ submission_id: "S" }, [e("m", "manual", "1", "100"), e("a", "email", "2", "200")]).values.offer_amount).toBe("100");
  });
});
