import { handle } from "@/lib/server/api";
import { repo, files } from "@/lib/server/context";
import { notFound } from "@/lib/server/errors";

/** Opens or downloads an email attachment from the Google Drive file it points to (no copy is made). ?download=1 forces a download. */
export const GET = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const a = await repo().get("Email_Attachments", (await ctx.params).id);
  if (!a?.drive_file_id) throw notFound("Attachment");
  const name = (a.filename || "attachment").replace(/[^\w.\- ]+/g, "_"), dl = new URL(req.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(await files().get(a.drive_file_id)), { headers: { "content-type": a.mime_type || "application/octet-stream", "content-disposition": `${dl ? "attachment" : "inline"}; filename="${name}"` } });
});
