import { z } from "zod";
import { body, handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { resolveReview } from "@/lib/server/reviews";
export const PATCH = handle(async (req) => {
  const input = await body(req, z.object({
    reviewId: z.string().min(1), action: z.enum(["correct", "confirm", "dismiss"]),
    correction: z.object({ date: z.iso.date(), description: z.string().trim().min(1).max(500), amount: z.number().positive(), direction: z.enum(["credit", "debit"]) }).optional(),
  }));
  return resolveReview(repo(), { ...input, actor: actorOf(req) });
});
