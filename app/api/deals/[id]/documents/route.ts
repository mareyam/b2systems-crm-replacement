import { handle, actorOf } from "@/lib/server/api";
import { repo, files } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { sha256 } from "@/lib/ids";
import { AppError, notFound } from "@/lib/server/errors";
export const maxDuration = 120;
const MAX = 22 * 1024 * 1024;
/** Stores a supporting PDF (such as the client application) with the deal. It is kept, not analysed. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const r = repo(); await requireSchema(r);
  const deal = await r.get("Deals", id); if (!deal) throw notFound("Deal");
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) throw new AppError("Attach a PDF file");
  if (!file.size || file.size > MAX) throw new AppError("PDF must be between 1 byte and 22 MB");
  const data = Buffer.from(await file.arrayBuffer());
  if (data.subarray(0, 5).toString() !== "%PDF-") throw new AppError(`${file.name} is not a PDF`);
  const stored = await files().put(file.name.slice(0, 200), sha256(data), data);
  await audit(r, actorOf(req), [{ merchant_id: deal.merchant_id, entity_type: "document", entity_id: id, action: "uploaded", new_value: `${file.name.slice(0, 200)} ${stored.link}`.trim() }]);
  return { stored: true, name: file.name, link: stored.link };
});
