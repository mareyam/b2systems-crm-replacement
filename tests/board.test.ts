import { describe, expect, it } from "vitest";
import { fromEmail } from "@/lib/server/board";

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
