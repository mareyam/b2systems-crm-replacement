import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { reclassify } from "@/lib/server/mutations";
import { CATEGORIES, type CategoryKey } from "@/lib/transactions/categories";
export const PATCH = handle(async (req) => {
  const i = await body(req, z.object({
    items: z.array(z.object({ txId: z.string(), expected: z.string() })).min(1).max(1000),
    category: z.enum(CATEGORIES.map((c) => c[0]) as [CategoryKey, ...CategoryKey[]]).nullable(),
    reason: z.string().max(500).default(""),
  }));
  return reclassify(repo(), { ...i, actor: actorOf(req) });
});
