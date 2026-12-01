// Run it yourself: copies a service-account JSON file into .env.local. Prints no secrets.
import { readFileSync, writeFileSync, chmodSync } from "node:fs";
const [file, env = ".env.local"] = process.argv.slice(2);
if (!file) { console.error("Usage: npm run google:key -- <path to downloaded .json>"); process.exit(1); }
let key;
try { key = JSON.parse(readFileSync(file, "utf8")); } catch { console.error("Could not read that file as JSON."); process.exit(1); }
if (key.type !== "service_account" || !key.client_email || !key.private_key) { console.error("This is not a service account key file."); process.exit(1); }
let text = readFileSync(env, "utf8");
const set = (name, value) => { const line = `${name}=${value}`, re = new RegExp(`^${name}=.*$`, "m"); text = re.test(text) ? text.replace(re, () => line) : `${text.trimEnd()}\n${line}\n`; };
set("GOOGLE_SERVICE_ACCOUNT_EMAIL", key.client_email);
set("GOOGLE_PRIVATE_KEY", `"${key.private_key.replace(/\n/g, "\\n")}"`);
// OAuth takes priority when all three are filled, so clear its token
set("GOOGLE_OAUTH_REFRESH_TOKEN", "");
writeFileSync(env, text); chmodSync(env, 0o600);
console.log(`Saved to ${env}. Share the spreadsheet and Drive folder with: ${key.client_email}`);
