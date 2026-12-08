import { z } from "zod";
import { body, handle } from "@/lib/server/api";
import { ghlClient } from "@/lib/server/ghl";
import { repo } from "@/lib/server/context";
import { syncContractStatus } from "@/lib/server/contracts";

/** POST { submissionId? }: asks GoHighLevel for the status of the contracts (of one submission, or all) and saves it. Sends the merchant's contract when the funder has signed. */
export const POST = handle(async (req) => {
  const i = await body(req, z.object({ submissionId: z.string().max(100).optional() }));
  const changed = await syncContractStatus(repo(), ghlClient(), i.submissionId ?? "");
  return { ok: true, changed };
});
