import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { upsertDealOpportunity, STAGES } from "@/lib/server/ghl-opportunity";
import type { Ghl } from "@/lib/server/ghl";

const stages = Object.fromEntries(STAGES.map((s, i) => [s, `S${i}`]));
const setup = async (pipeline: boolean) => {
  const repo = new Repository(localSheetsClient(null, undefined), 0); await repo.setupSchema();
  await repo.create("Merchants", [{ merchant_id: "M1", legal_name: "ACME LLC", created_at: "", updated_at: "" }]);
  await repo.create("Deals", [{ deal_id: "D1", merchant_id: "M1", status: "processing", requested_amount: "150k", created_at: "", updated_at: "" }]);
  const calls: unknown[][] = [];
  let opp: { id: string; name: string } | null = null; const ghl = { findOpportunity: async () => (opp ? [opp] : []), pipeline: async () => (pipeline ? { id: "P1", stages } : null), createOpportunity: async (i: unknown) => { calls.push(["create", i]); opp = { id: "OPP1", name: "ACME LLC - $150,000" }; return { id: "OPP1" }; }, updateOpportunity: async (id: string, i: unknown) => { calls.push(["update", id, i]); } } as unknown as Ghl;
  return { repo, ghl, calls };
};
describe("deal opportunity in the b2system pipeline", () => {
  it("has the six stages in order", () => expect([...STAGES]).toEqual(["Email Sent", "Contract Sent", "Contract Viewed", "Contract Signed", "Approved / Funded", "Declined"]));
  it("creates it in Email Sent once, then only finds and refreshes it (no duplicate)", async () => {
    const { repo, ghl, calls } = await setup(true);
    expect(await upsertDealOpportunity(repo, ghl, "D1", "C1")).toEqual({ id: "OPP1", created: true });
    expect(calls[0]).toEqual(["create", { pipelineId: "P1", stageId: "S0", contactId: "C1", name: "ACME LLC - $150,000", value: 150000 }]);
    expect((await repo.get("Deals", "D1"))?.ghl_opportunity_id).toBe("OPP1");
    expect(await upsertDealOpportunity(repo, ghl, "D1", "C1")).toEqual({ id: "OPP1", created: false });
    expect(calls[1]).toEqual(["update", "OPP1", { name: "ACME LLC - $150,000", value: 150000 }]);
  });
  it("skips when the pipeline is missing", async () => { const { repo, ghl, calls } = await setup(false); expect(await upsertDealOpportunity(repo, ghl, "D1", "C1")).toHaveProperty("skipped"); expect(calls).toHaveLength(0); });
});
