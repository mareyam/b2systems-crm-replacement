import { handle } from "@/lib/server/api";
import { repo, files } from "@/lib/server/context";
import { notFound } from "@/lib/server/errors";
export const GET = handle(async (_req, ctx: { params: Promise<{ id: string }> }) => {
  const s = await repo().get("Statements", (await ctx.params).id);
  if (!s?.drive_file_id) throw notFound("Stored PDF");
  return new Response(new Uint8Array(await files().get(s.drive_file_id)), { headers: { "content-type": "application/pdf", "content-disposition": "inline" } });
});
