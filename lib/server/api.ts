import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, isAppError } from "./errors";

export const actorOf = (req: Request) => {
  const h = req.headers.get("authorization");
  if (h?.startsWith("Basic ")) return Buffer.from(h.slice(6), "base64").toString().split(":")[0] || "operator";
  return "local operator";
};
export function handle<C = unknown>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      const origin = req.headers.get("origin");
      if (req.method !== "GET" && origin && new URL(origin).host !== req.headers.get("host")) throw new AppError("Cross-origin request refused", 403);
      const out = await fn(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof z.ZodError) return NextResponse.json({ error: "Invalid input: " + e.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ") }, { status: 400 });
      if (isAppError(e)) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Unexpected server error" }, { status: 500 });
    }
  };
}
export const body = async <T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> => schema.parse(await req.json().catch(() => { throw new AppError("Body must be JSON"); }));
