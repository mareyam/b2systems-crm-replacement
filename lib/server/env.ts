const has = (k: string) => !!process.env[k]?.trim();
export const backend = () => (process.env.DATA_BACKEND === "local" ? "local" : "google") as "local" | "google";
export const fundersSpreadsheetId = () => process.env.GOOGLE_FUNDERS_SPREADSHEET_ID?.trim() ?? "";
export const spreadsheetId = () => process.env.GOOGLE_SPREADSHEET_ID?.trim() ?? "";
export const googleAuthMode = () =>
  has("GOOGLE_OAUTH_REFRESH_TOKEN") && has("GOOGLE_OAUTH_CLIENT_ID") && has("GOOGLE_OAUTH_CLIENT_SECRET") ? "oauth"
  : has("GOOGLE_SERVICE_ACCOUNT_EMAIL") && has("GOOGLE_PRIVATE_KEY") ? "service-account" : null;
/** EXTRACTION_PROVIDER wins; otherwise whichever API key is present. */
export function extractionProvider() {
  const chosen = process.env.EXTRACTION_PROVIDER?.trim().toLowerCase();
  const id: "openai" | "anthropic" = chosen === "openai" || chosen === "anthropic" ? chosen : has("OPENAI_API_KEY") && !has("ANTHROPIC_API_KEY") ? "openai" : has("ANTHROPIC_API_KEY") ? "anthropic" : "openai";
  return id === "openai"
    ? { id, label: "OpenAI", keyName: "OPENAI_API_KEY", model: process.env.OPENAI_MODEL || "gpt-6-luna", configured: has("OPENAI_API_KEY") }
    : { id, label: "Claude", keyName: "ANTHROPIC_API_KEY", model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5", configured: has("ANTHROPIC_API_KEY") };
}
/** Names only — never values. */
export function missingConfig() {
  const out: string[] = [];
  if (backend() === "google") {
    if (!spreadsheetId()) out.push("GOOGLE_SPREADSHEET_ID");
    if (!googleAuthMode()) out.push("GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY (or GOOGLE_OAUTH_CLIENT_ID / _SECRET / _REFRESH_TOKEN)");
    if (!has("GOOGLE_DRIVE_FOLDER_ID")) out.push("GOOGLE_DRIVE_FOLDER_ID");
  }
  const x = extractionProvider();
  if (!x.configured) out.push(x.keyName);
  return out;
}
