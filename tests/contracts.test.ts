import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { checkContract, sendSubmissionContract, syncContractStatus } from "@/lib/server/contracts";
import type { Ghl } from "@/lib/server/ghl";

const rec = (id: string, email: string, order: number, primary = false) => ({ id, email, order, primary, done: false });
describe("checking the contract draft before it is sent", () => {
  it("passes when the merchant signs first and the lender signs second", () => expect(checkContract({ status: "draft", recipients: [rec("M", "o@x.com", 1, true), rec("L", "Deals@Kapitus.com", 2)] }, "M", "deals@kapitus.com")).toEqual([]));
  it("fails when both sign at the same time", () => expect(checkContract({ status: "draft", recipients: [rec("M", "o@x.com", 1, true), rec("L", "d@k.com", 1)] }, "M", "d@k.com").join()).toMatch(/does not sign before/));
  it("fails for the wrong lender or a missing signer", () => {
    expect(checkContract({ status: "draft", recipients: [rec("M", "o@x.com", 1, true), rec("L", "other@k.com", 2)] }, "M", "d@k.com").join()).toMatch(/lender .* is not a signer/);
    expect(checkContract({ status: "draft", recipients: [rec("L", "d@k.com", 2)] }, "M", "d@k.com").join()).toMatch(/merchant is not a signer/);
  });
});

const setup = async (order: number) => {
  const repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema();
  await repo.create("Merchants", [{ merchant_id: "M1", legal_name: "ACME LLC", created_at: "", updated_at: "" }]);
  await repo.create("Applicants", [{ applicant_id: "A1", merchant_id: "M1", first_name: "Sam", last_name: "Lee", email: "sam@acme.com", role: "Owner", ownership_pct: "100", created_at: "", updated_at: "" }]);
  await repo.create("Deals", [{ deal_id: "D1", merchant_id: "M1", status: "processing", ghl_opportunity_id: "OPP1", created_at: "", updated_at: "" }]);
  await repo.create("Lender_Submissions", [{ submission_id: "S1", merchant_id: "M1", deal_id: "D1", lender_key: "L1", lender_name: "Kapitus", status: "open", funder_email: "deals@kapitus.com", created_at: "", updated_at: "" }]);
  const log: unknown[][] = []; let doc = "draft";
  const ghl = { customFieldIds: async () => ({}), upsertMerchantContact: async (i: { standard: unknown }) => { log.push(["merchant"]); return { id: "MC1" }; }, pipeline: async () => ({ id: "P", stages: { "Contract Sent": "S2", "Contract Viewed": "S3", "Contract Signed": "S4" } }),
    createContract: async (i: unknown) => { log.push(["create", i]); return { documentId: "DOC1" }; }, contract: async () => ({ id: "DOC1", status: doc, recipients: [rec("MC1", "sam@acme.com", 1, true), rec("LC", "deals@kapitus.com", order)] }),
    sendContract: async () => { log.push(["send"]); doc = "sent"; }, moveOpportunity: async (id: string, st: string) => { log.push(["move", id, st]); } } as unknown as Ghl;
  return { repo, ghl, log, setDoc: (s: string) => { doc = s; } };
};
describe("sending the contract of one lender submission", () => {
  it("sends once, saves it on that submission, moves the opportunity, and refuses a second send", async () => {
    const { repo, ghl, log } = await setup(2);
    expect(await sendSubmissionContract(repo, ghl, "S1", "t")).toMatchObject({ documentId: "DOC1", status: "Sent" });
    expect(log.filter((l) => l[0] === "send")).toHaveLength(1); expect(log).toContainEqual(["move", "OPP1", "S2"]);
    expect(await repo.get("Lender_Submissions", "S1")).toMatchObject({ contract_document_id: "DOC1", contract_status: "Sent" });
    await expect(sendSubmissionContract(repo, ghl, "S1", "t")).rejects.toThrow(/already sent/);
  });
  it("does not send when the signing order is wrong", async () => {
    const { repo, ghl, log } = await setup(1);
    await expect(sendSubmissionContract(repo, ghl, "S1", "t")).rejects.toThrow(/NOT sent.*signing order/);
    expect(log.some((l) => l[0] === "send")).toBe(false); expect((await repo.get("Lender_Submissions", "S1"))?.contract_document_id ?? "").toBe("");
  });
  it("marks Signed only when GoHighLevel says completed, and never goes backwards", async () => {
    const { repo, ghl, log, setDoc } = await setup(2);
    await sendSubmissionContract(repo, ghl, "S1", "t");
    setDoc("viewed"); await syncContractStatus(repo, ghl); expect((await repo.get("Lender_Submissions", "S1"))?.contract_status).toBe("Viewed");
    setDoc("sent"); await syncContractStatus(repo, ghl); expect((await repo.get("Lender_Submissions", "S1"))?.contract_status).toBe("Viewed");
    setDoc("completed"); await syncContractStatus(repo, ghl); expect(await repo.get("Lender_Submissions", "S1")).toMatchObject({ contract_status: "Signed", contract_signed_ref: "DOC1" });
    expect(log).toContainEqual(["move", "OPP1", "S4"]);
  });
});
