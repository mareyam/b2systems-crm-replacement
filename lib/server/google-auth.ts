
import { JWT, OAuth2Client } from "google-auth-library";
import { googleAuthMode } from "./env";
import { AppError } from "./errors";

let client: JWT | OAuth2Client | null = null;
async function token(): Promise<string> {
  if (!client) {
    const mode = googleAuthMode();
    if (!mode) throw new AppError("Google credentials are not configured. See Settings.", 503);
    if (mode === "oauth") {
      const c = new OAuth2Client({ clientId: process.env.GOOGLE_OAUTH_CLIENT_ID, clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET });
      c.setCredentials({ refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN });
      client = c;
    } else {
      client = new JWT({ email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key: process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
        scopes: ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive"] });
    }
  }
  const t = await client.getAccessToken();
  if (!t.token) throw new AppError("Google authentication failed", 502);
  return t.token;
}

/** fetch with auth and exponential backoff for Google rate limits (429) and 5xx. */
export async function googleFetch(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, cache: "no-store", headers: { ...init.headers, authorization: `Bearer ${await token()}` } });
    if (res.ok) return res;
    // 429 means the request was rejected, so it is safe to repeat even for appends
    const retryable = res.status === 429 || (retry && res.status >= 500);
    if (retryable && attempt < 5) { await new Promise((r) => setTimeout(r, Math.min(32000, 1000 * 2 ** attempt) + Math.random() * 500)); continue; }
    const body = await res.json().catch(() => null);
    throw new AppError(`Google API ${res.status}: ${body?.error?.message ?? res.statusText}`, res.status === 429 ? 429 : 502);
  }
}
