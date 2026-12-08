import { describe, expect, it } from "vitest";
import { contractState, contractStep, nextEvent } from "@/lib/deals/contract";

const at = (action: string, i: number) => ({ action, timestamp: `2026-12-0${i}T00:00:00Z` });
describe("contract steps", () => {
  it("opens Contract after the merchant signs and the last steps after both sign", () => {
    expect(contractStep(contractState([]))).toBeNull();
    expect(contractStep(contractState([at("sent", 1)]))).toBe(4);
    expect(contractStep(contractState([at("sent", 1), at("merchant_signed", 2)]))).toBe(5);
    expect(contractStep(contractState([at("sent", 1), at("merchant_signed", 2), at("funder_signed", 3)]))).toBe(6);
  });
  it("undoes a mistake and reads contracts sent by the app", () => {
    expect(nextEvent(contractState([at("sent", 1), at("sent:undo", 2)]))).toBe("sent");
    expect(contractStep(contractState([], [{ contract_sent_at: "x", contract_status: "Signed", merchant_contract_status: "Signed" }]))).toBe(6);
  });
});
