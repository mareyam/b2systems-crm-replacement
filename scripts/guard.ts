/** Scripts that write require a copy: --target <id> must equal GOOGLE_SPREADSHEET_ID and differ from the protected original. */
export function requireCopy() {
  const target = process.argv[process.argv.indexOf("--target") + 1], configured = process.env.GOOGLE_SPREADSHEET_ID?.trim(), original = process.env.PROTECTED_SPREADSHEET_ID?.trim();
  const stop = (m: string): never => { console.error(m); process.exit(1); };
  if (!original) stop("Set PROTECTED_SPREADSHEET_ID to your original spreadsheet ID.");
  if (!process.argv.includes("--target") || !target) stop("Pass --target <spreadsheet copy ID>.");
  if (target === original) stop("Refusing: the target is the protected original spreadsheet.");
  if (target !== configured) stop("--target must match GOOGLE_SPREADSHEET_ID.");
  return target;
}
