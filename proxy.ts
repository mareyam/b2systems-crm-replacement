import { NextResponse, type NextRequest } from "next/server";

/** Basic auth. Without APP_PASSWORD the app only answers on localhost. */
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD, user = process.env.APP_USERNAME || "operator";
  if (!password) {
    const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
    return ["localhost", "127.0.0.1", "[::1]"].includes(host) ? NextResponse.next() : new NextResponse("Set APP_PASSWORD to allow non-local access.", { status: 403 });
  }
  if (req.headers.get("authorization") === "Basic " + btoa(`${user}:${password}`)) return NextResponse.next();
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Underwriting"' } });
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
