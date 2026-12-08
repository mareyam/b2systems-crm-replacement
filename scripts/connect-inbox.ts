/** One-time "Sign in with Google" for the CC inbox, read-only. Saves INBOX_REFRESH_TOKEN in .env.local; the token is never printed. */
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const { GOOGLE_OAUTH_CLIENT_ID: id, GOOGLE_OAUTH_CLIENT_SECRET: secret, INBOX_EMAIL: email } = process.env;
const redirect = "http://localhost:53682", state = randomBytes(16).toString("hex");
const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: id!, redirect_uri: redirect, response_type: "code", scope: "https://www.googleapis.com/auth/gmail.readonly", access_type: "offline", prompt: "consent", login_hint: email ?? "", state });
const server = createServer(async (req, res) => {
  const q = new URL(req.url ?? "/", redirect).searchParams;
  if (q.get("state") !== state) return void res.end("Waiting for Google sign-in.");
  const t = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: id!, client_secret: secret!, code: q.get("code") ?? "", redirect_uri: redirect, grant_type: "authorization_code" }) }).then((r) => r.json());
  if (t.refresh_token) {
    const env = readFileSync(".env.local", "utf8");
    writeFileSync(".env.local", /^INBOX_REFRESH_TOKEN=.*$/m.test(env) ? env.replace(/^INBOX_REFRESH_TOKEN=.*$/m, () => `INBOX_REFRESH_TOKEN=${t.refresh_token}`) : `${env}\nINBOX_REFRESH_TOKEN=${t.refresh_token}\n`);
  }
  const message = t.refresh_token ? "Inbox connected. You can close this tab." : `Not connected: ${t.error ?? q.get("error") ?? "unknown error"}`;
  res.end(message); console.log(message); server.close();
});
server.listen(53682, "127.0.0.1", () => console.log(`Open this link and sign in as ${email}:\n\n${url}\n`));
