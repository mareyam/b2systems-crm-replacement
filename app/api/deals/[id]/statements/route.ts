import { handle, actorOf } from "@/lib/server/api";
import { repo, files } from "@/lib/server/context";
import { ingestStatement } from "@/lib/bank-statements/ingest";
import { extractStatement } from "@/lib/bank-statements/extract";
import { saveAnalysis } from "@/lib/server/deals";
import { AppError } from "@/lib/server/errors";
export const maxDuration = 800;
const MAX = 22 * 1024 * 1024; // base64 must fit the 32 MB model request limit
/** One PDF per request; the client uploads several sequentially and shows each status. */
export const POST = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError("Attach a PDF file");
  if (!file.size || file.size > MAX) throw new AppError("PDF must be between 1 byte and 22 MB");
  const actor = actorOf(req);
  const result = await ingestStatement({ repo: repo(), files: files(), extract: extractStatement }, { dealId: id, filename: file.name.slice(0, 200), data: Buffer.from(await file.arrayBuffer()), actor, reprocess: form?.get("reprocess") === "true" });
  let analysisError = "";
  if (!result.duplicate) await saveAnalysis(repo(), id, actor).catch((e) => { analysisError = e.message; });
  return { ...result, analysisError };
});
