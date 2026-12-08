import { handle } from "@/lib/server/api";
import { refreshStats } from "@/lib/server/stats";

export const POST = handle(async () => { refreshStats(); return { ok: true }; });
