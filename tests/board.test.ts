import { describe, expect, it } from "vitest";
import { fromEmail } from "@/lib/server/board";
import { columnOf } from "@/lib/contracts-stages";
import { stageId } from "@/lib/server/ghl-opportunity";

const none = { sent: "", merchantSigned: "", funderSigned: "" };
const mail = (o: Record<string, string>) => ({ from_name: "Funder", merchant_name: "Shop", to_email: "owner@shop.com", cc: "", email_date: "2026-12-08", ai_type: "other", ai_signed: "nobody", ...o });
const shop = ["owner@shop.com"];

describe("moving cards from emails", () => {
  it("moves only on a clear contract from the funder to the merchant", () => {
    expect(fromEmail(none, mail({}), shop)).toBeNull();
    expect(fromEmail(none, mail({ ai_type: "contract_sent", to_email: "us@x.com" }), shop)).toBeNull();
    expect(fromEmail(none, mail({ ai_type: "contract_sent" }), shop)?.sent).toBe("2026-12-08");
  });
  it("lets each side sign only for itself, and never goes back", () => {
    expect(fromEmail(none, mail({ ai_type: "contract_signed", ai_signed: "nobody" }), shop)).toBeNull();
    expect(fromEmail(none, mail({ from_name: "Shop", ai_type: "contract_signed", ai_signed: "sender" }), shop)?.merchantSigned).toBe("2026-12-08");
    expect(fromEmail({ ...none, sent: "a" }, mail({ ai_type: "contract_sent" }), shop)).toBeNull();
  });
});

describe("columns and pipeline stages", () => {
  const sub = { submission_id: "S", email_sent_date: "2026-12-08", contract_status: "Not Sent", merchant_contract_status: "Signed" };
  const ev = (kind: string, review_status = "confirmed") => ({ event_id: kind, submission_id: "S", kind, review_status, data_json: "{}", source: "manual", event_date: "2026-12-09" });
  it("puts funded and declined in their own columns, and drops a rejected one", () => {
    expect(columnOf(sub, [], false)).toBe("merchant");
    expect(columnOf(sub, [ev("funded")], false)).toBe("funded");
    expect(columnOf(sub, [ev("declined")], false)).toBe("declined");
    expect(columnOf(sub, [ev("funded", "rejected")], false)).toBe("merchant");
  });
  it("finds a stage by its new or earlier name", () => {
    expect(stageId({ "Email Sent": "a" }, "Sent to funder")).toBe("a");
    expect(stageId({ "Sent to funder": "b" }, "Email Sent")).toBe("b");
    expect(stageId({ Declined: "d" }, "Declined")).toBe("d");
  });
});
