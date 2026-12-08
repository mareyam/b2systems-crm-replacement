import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { checkContract, sendSubmissionContract, syncContractStatus } from "@/lib/server/contracts";
import type { Ghl } from "@/lib/server/ghl";

const rec = (id: string) => ({ id, email: "x@y.com", order: 1, primary: true, done: false });
describe("checking the contract draft before it is sent", () => {
  it("passes for a draft with only the right signer", () => expect(checkContract({ status: "draft", recipients: [rec("F")] }, "F")).toEqual([]));
  it("fails for the wrong signer, two signers or a document that is not a draft", () => {
    expect(checkContract({ status: "draft", recipients: [rec("M")] }, "F").join()).toMatch(/not the right contact/);
    expect(checkContract({ status: "draft", recipients: [rec("F"), rec("M")] }, "F").join()).toMatch(/2 signers/);
    expect(checkContract({ status: "sent", recipients: [rec("F")] }, "F").join()).toMatch(/not a draft/);
  });
});

const IDS = { "Contract Merchant Name": "f1", "Contract Funder Name": "f2" };
const setup = async (opts: { funderContact?: string; recipientsFor?: (contactId: string) => string[] } = {}) => {
  const repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema();
  await repo.create("Merchants", [{ merchant_id: "M1", legal_name: "ACME LLC", created_at: "", updated_at: "" }]);
  await repo.create("Applicants", [{ applicant_id: "A1", merchant_id: "M1", first_name: "Sam", last_name: "Lee", email: "sam@acme.com", role: "Owner", ownership_pct: "100", created_at: "", updated_at: "" }]);
  await repo.create("Deals", [{ deal_id: "D1", merchant_id: "M1", status: "processing", requested_amount: "150000", ghl_opportunity_id: "OPP1", created_at: "", updated_at: "" }]);
  await repo.create("Lender_Submissions", [{ submission_id: "S1", merchant_id: "M1", deal_id: "D1", lender_key: "L1", lender_name: "Kapitus", status: "open", ghl_funder_contact_id: opts.funderContact ?? "FC", created_at: "", updated_at: "" }]);
  const log: unknown[][] = []; const docs: Record<string, { contact: string; status: string }> = {}; let n = 0;
  const ghl = { customFieldIds: async () => IDS, upsertMerchantContact: async () => ({ id: "MC" }), pipeline: async () => ({ id: "P", stages: { "Contract Sent": "S2", "Contract Viewed": "S3", "Contract Signed": "S4" } }),
    setContactFields: async (id: string, f: unknown) => { log.push(["fields", id, f]); },
    createContract: async (i: { contactId: string }) => { const id = `DOC${++n}`; docs[id] = { contact: i.contactId, status: "draft" }; log.push(["create", i.contactId]); return { documentId: id }; },
    contract: async (id: string) => (docs[id] ? { id, status: docs[id].status, recipients: (opts.recipientsFor ? opts.recipientsFor(docs[id].contact) : [docs[id].contact]).map(rec) } : null),
    sendContract: async ({ documentId }: { documentId: string }) => { log.push(["send", docs[documentId].contact]); docs[documentId].status = "sent"; }, moveOpportunity: async (id: string, st: string) => { log.push(["move", id, st]); } } as unknown as Ghl;
  return { repo, ghl, log, docs };
};

describe("contracts of one lender submission: funder first, then the merchant", () => {
  it("sends to the funder, with this submission's details written on the funder's contact, and refuses a second send", async () => {
    const { repo, ghl, log } = await setup();
    expect(await sendSubmissionContract(repo, ghl, "S1", "funder", "t")).toMatchObject({ role: "funder", status: "Sent" });
    expect(log).toContainEqual(["fields", "FC", [{ id: "f1", field_value: "ACME LLC" }, { id: "f2", field_value: "Kapitus" }]]);
    expect(log).toContainEqual(["send", "FC"]); expect(log).toContainEqual(["move", "OPP1", "S2"]);
    expect(await repo.get("Lender_Submissions", "S1")).toMatchObject({ contract_document_id: "DOC1", contract_status: "Sent" });
    await expect(sendSubmissionContract(repo, ghl, "S1", "funder", "t")).rejects.toThrow(/already sent/);
  });
  it("finds the funder's contact from the email that went to it when the submission has none saved, and saves it", async () => {
    const { repo, ghl, log } = await setup({ funderContact: "" });
    await repo.create("Lender_Outreach", [{ outreach_id: "O1", merchant_id: "M1", deal_id: "D1", lender_key: "L1", lender_name: "Kapitus", to_email: "d@k.com", status: "sent", ghl_contact_id: "FC9", sent_at: "2026-01-01T00:00:00Z" }]);
    await sendSubmissionContract(repo, ghl, "S1", "funder", "t");
    expect(log).toContainEqual(["send", "FC9"]); expect((await repo.get("Lender_Submissions", "S1"))?.ghl_funder_contact_id).toBe("FC9");
  });
  it("says so when the lender has no GoHighLevel contact at all", async () => { const { repo, ghl } = await setup({ funderContact: "" }); await expect(sendSubmissionContract(repo, ghl, "S1", "funder", "t")).rejects.toThrow(/Send it an email first/); });
  it("never sends the merchant's contract before the funder has signed", async () => {
    const { repo, ghl, log } = await setup(); await sendSubmissionContract(repo, ghl, "S1", "funder", "t");
    await expect(sendSubmissionContract(repo, ghl, "S1", "merchant", "t")).rejects.toThrow(/funder has not signed/);
    expect(log.filter((l) => l[0] === "send")).toHaveLength(1);
  });
  it("sends the merchant's contract by itself once the funder's is completed, and marks Fully signed only when both are", async () => {
    const { repo, ghl, log, docs } = await setup(); await sendSubmissionContract(repo, ghl, "S1", "funder", "t");
    docs.DOC1.status = "viewed"; await syncContractStatus(repo, ghl); expect((await repo.get("Lender_Submissions", "S1"))?.contract_status).toBe("Viewed"); expect(log.some((l) => l[0] === "send" && l[1] === "MC")).toBe(false);
    docs.DOC1.status = "completed"; await syncContractStatus(repo, ghl);
    expect(await repo.get("Lender_Submissions", "S1")).toMatchObject({ contract_status: "Signed", merchant_contract_document_id: "DOC2", merchant_contract_status: "Sent" });
    expect(log).toContainEqual(["send", "MC"]); expect(log.filter((l) => l[0] === "move").pop()).toEqual(["move", "OPP1", "S2"]); // funder signed alone: still "Contract Sent"
    docs.DOC2.status = "completed"; await syncContractStatus(repo, ghl);
    expect(await repo.get("Lender_Submissions", "S1")).toMatchObject({ merchant_contract_status: "Signed" }); expect(log.filter((l) => l[0] === "move").pop()).toEqual(["move", "OPP1", "S4"]);
  });
  it("does nothing for a status that is older than what we have", async () => {
    const { repo, ghl, docs } = await setup(); await sendSubmissionContract(repo, ghl, "S1", "funder", "t");
    docs.DOC1.status = "completed"; await syncContractStatus(repo, ghl, "S1"); docs.DOC1.status = "sent"; await syncContractStatus(repo, ghl, "S1");
    expect((await repo.get("Lender_Submissions", "S1"))?.contract_status).toBe("Signed");
  });
  it("does not send when the funder's contact is the merchant's contact, or the draft has the wrong signers", async () => {
    const a = await setup({ funderContact: "MC" }); await expect(sendSubmissionContract(a.repo, a.ghl, "S1", "funder", "t")).rejects.toThrow(/same as a merchant/); expect(a.log.some((l) => l[0] === "send")).toBe(false);
    const b = await setup({ recipientsFor: (c) => [c, "OTHER"] }); await expect(sendSubmissionContract(b.repo, b.ghl, "S1", "funder", "t")).rejects.toThrow(/NOT sent/); expect(b.log.some((l) => l[0] === "send")).toBe(false);
    expect((await b.repo.get("Lender_Submissions", "S1"))?.contract_document_id ?? "").toBe("");
  });
});
