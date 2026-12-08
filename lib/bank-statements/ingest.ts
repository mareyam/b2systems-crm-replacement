import type { DataStore } from "@/lib/data/store";
import type { FileStore } from "@/lib/google-drive/drive";
import type { Statement, StatementChecks, Transaction } from "@/types";
import { toAccount, toStatement, toTransaction, joinChecks, fromChecks } from "@/lib/google-sheets/records";
import { suggest } from "@/lib/transactions/classify";
import { LABEL } from "@/lib/transactions/categories";
import { reconcile } from "@/lib/reconciliation/reconcile";
import { audit } from "@/lib/server/audit";
import { requireSchema } from "@/lib/data/ready";
import { AppError, notFound } from "@/lib/server/errors";
import { randomId, sha256, stableId } from "@/lib/ids";
import type { Extraction } from "./extraction-schema";
import type { Extractor } from "./types";

const isDate = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + "T00:00:00Z").toISOString().startsWith(d);
const norm = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();

export function normalise(x: Extraction) {
  const errors: string[] = [...x.warnings];
  const rows: Extraction["transactions"] = [];
  const rejected: { row: Extraction["transactions"][number]; problem: string }[] = [];
  x.transactions.forEach((t, i) => {
    const problem = !isDate(t.date) ? "date" : t.amount === null || !Number.isFinite(t.amount) ? "amount" : !t.direction && t.amount !== 0 ? "credit/debit direction" : null;
    if (problem) rejected.push({ row: t, problem });
    if (problem) errors.push(`Row ${i + 1} (page ${t.page ?? "?"}) not saved: missing or invalid ${problem}. Source: ${t.source_text}`);
    else rows.push(t);
  });
  return { rows, errors, rejected };
}

/**
 * Matches extracted rows to stored rows so reprocessing never duplicates. A match needs the same
 * date and signed amount; description similarity only decides which of several equal rows pairs.
 */
export function matchExisting<T extends { date: string; amount: number; description: string }>(existing: T[], incoming: T[]) {
  const free = new Set(existing);
  const unmatched: T[] = [];
  const pass = (list: T[], same: (a: T, b: T) => boolean) => list.filter((n) => { const hit = [...free].find((e) => e.date === n.date && Math.abs(e.amount - n.amount) < 0.005 && same(e, n)); if (hit) free.delete(hit); return !hit; });
  unmatched.push(...pass(pass(incoming, (e, n) => norm(e.description) === norm(n.description)), () => true));
  return { added: unmatched, notFoundAgain: [...free] };
}

/** Same check number on rows with different amounts: kept as separate rows, but a person must confirm. */
export function duplicateChecks<T extends { check_number: string; amount: number }>(rows: T[]) {
  const g = new Map<string, T[]>();
  for (const t of rows) if (t.check_number) g.set(t.check_number, [...(g.get(t.check_number) ?? []), t]);
  return [...g.entries()].filter(([, v]) => v.length > 1).map(([num, v]) => ({ num, rows: v, sameAmount: new Set(v.map((t) => t.amount.toFixed(2))).size === 1 }));
}

const inFlight = new Set<string>();
type IngestInput = { dealId: string; filename: string; data: Buffer; actor: string; reprocess?: boolean };

/** Rejects a PDF already used elsewhere before anything is stored or sent for extraction. */
export async function ingestStatement(deps: { repo: DataStore; files: FileStore; extract: Extractor }, input: IngestInput) {
  const sha = sha256(input.data);
  if (inFlight.has(sha)) throw new AppError("This file is already being processed.", 409);
  inFlight.add(sha);
  try { return await processStatement(deps, input); } finally { inFlight.delete(sha); }
}

async function processStatement(
  deps: { repo: DataStore; files: FileStore; extract: Extractor },
  input: IngestInput,
) {
  const { repo, files, extract } = deps;
  const { dealId, filename, data, actor } = input;
  if (data.subarray(0, 5).toString() !== "%PDF-") throw new AppError(`${filename} is not a PDF`);
  await requireSchema(repo);
  const deal = await repo.get("Deals", dealId);
  if (!deal) throw notFound("Deal");
  const merchantId = deal.merchant_id;
  if (!(await repo.get("Merchants", merchantId))) throw notFound("Merchant");
  const sha = sha256(data), jobId = randomId("JOB");
  const sameFile = await repo.find("Statements", { file_sha256: sha });
  for (const s of sameFile) {
    const owner = (await repo.get("Deals", s.deal_id))?.merchant_id;
    if (owner !== merchantId) throw new AppError(`Duplicate file: this PDF is already in deal ${s.deal_id}, which belongs to a different merchant. Nothing was uploaded. Open that deal and use "Merge into" to bring its statements here.`, 409);
    if (s.deal_id !== dealId) throw new AppError(`Duplicate file: this PDF is already on deal ${s.deal_id}. Nothing was uploaded.`, 409);
  }
  const done = sameFile.find((s) => s.status !== "processing");
  if (done && !input.reprocess) return { filename, statementId: done.statement_id, duplicate: true, added: 0, alreadyPresent: Number(done.tx_count) || 0, warnings: ["This exact file was already uploaded. Tick reprocess to extract it again."], reconciliation: "unchanged" };
  const job = { job_id: jobId, merchant_id: merchantId, pdf_filename: filename, file_sha256: sha, deal_id: dealId, statement_id: "", job_type: "extract_statement", status: "processing", started_at: new Date().toISOString(), finished_at: "", error_message: "", attempts: 1, created_by: actor };
  await repo.create("Jobs", [job]);
  const finish = (status: string, statement_id: string, error_message = "") => repo.update("Jobs", [{ id: jobId, set: { status, statement_id, error_message: error_message.slice(0, 45000), finished_at: new Date().toISOString() } }]);

  try {
    const stored = await files.put(filename, sha, data);
    const x = await extract(data, filename);
    // a pending row often has no date printed: it gets the latest date in the file, and a warning
    const latest = x.transactions.map((t) => t.date).filter((d): d is string => isDate(d)).sort().pop() ?? null;
    let undated = 0;
    for (const t of x.transactions) if (latest && !isDate(t.date) && /pending/i.test(`${t.section ?? ""} ${t.source_text}`)) { t.date = latest; t.section = "Pending"; undated++; }
    const { rows, errors, rejected } = normalise(x);
    if (undated) errors.push(`${undated} pending row(s) had no date: saved with ${latest}, the latest date in the file.`);
    // Not every upload is a monthly statement (for example an account activity printout): take what is there and say what was missing.
    const printed = x.account_last4?.replace(/\D/g, "").slice(-4) ?? "";
    const last4 = printed.length === 4 ? printed : filename.match(/(?:\.\.\.|…|x{2,})(\d{4})(?!\d)/i)?.[1] ?? "0000";
    if (last4 === "0000") errors.push("No account number found. Saved under account 0000: check which account this is.");
    if (!isDate(x.period_start) || !isDate(x.period_end) || x.period_start > x.period_end) {
      const dates = rows.map((t) => t.date!).sort();
      if (dates.length) {
        x.period_start = dates[0]; x.period_end = dates[dates.length - 1];
        errors.push(`Not a full statement: no statement period printed, so the first and last transaction dates are used (${x.period_start} to ${x.period_end}). Check for missing money out and overlap with other statements.`);
      }
    }
    if (!rows.length || !x.period_start || !x.period_end) throw new AppError(`No usable transactions were extracted. ${errors.slice(0, 5).join(" ")}`, 422);

    const now = new Date().toISOString();
    const short = merchantId.replace(/^MER-/, "");
    const accounts = (await repo.find("Accounts", { merchant_id: merchantId })).map(toAccount);
    let account = accounts.find((a) => String(a.account_last4).padStart(4, "0") === last4 && (!x.bank_name || !a.bank_name || norm(a.bank_name).split(" ")[0] === norm(x.bank_name).split(" ")[0]));
    const accountId = account?.account_id ?? (accounts.some((a) => a.account_id === `ACC-${short}-${last4}`) ? stableId("ACC", merchantId, last4, x.bank_name ?? "") : `ACC-${short}-${last4}`);

    const allStatements = (await repo.list("Statements")).map(toStatement);
    const prior = allStatements.find((s) => s.file_sha256 === sha && s.deal_id === dealId)
      ?? allStatements.find((s) => s.account_id === accountId && s.period_start === x.period_start && s.period_end === x.period_end);
    if (prior && prior.deal_id !== dealId) throw new AppError(`This account period already belongs to deal ${prior.deal_id} (${prior.statement_id}). It was not duplicated.`, 409);
    if (prior && (prior.account_id !== accountId || prior.period_start !== x.period_start || prior.period_end !== x.period_end))
      throw new AppError("The same file now reads as a different account or period. Nothing was changed; review manually.", 409);
    let statementId = prior?.statement_id ?? `STM-${short}-${last4}-${x.period_end.slice(0, 7).replace("-", "")}`;
    if (!prior && allStatements.some((s) => s.statement_id === statementId)) statementId += `-${x.period_end.slice(8)}-${sha.slice(0, 4)}`;

    const existing = (await repo.find("Transactions", { statement_id: statementId })).map(toTransaction);
    const seen = new Map<string, number>();
    const candidates: Transaction[] = rows.map((t) => {
      const mag = Math.abs(t.amount!), amount = mag === 0 ? 0 : t.direction === "credit" ? mag : -mag; // a $0.00 line (for example an ACH authorisation) is kept, with no sign
      const key = `${t.date}|${norm(t.description)}|${amount.toFixed(2)}`;
      const occurrence = (seen.get(key) ?? 0) + 1; seen.set(key, occurrence);
      const s = suggest(t.description, amount, x.account_holder ?? "");
      const flags = [s.reviewFlag, t.confidence !== "high" ? "Low extraction confidence: verify against the PDF." : "", t.page === null ? "Page number not determined." : ""].filter(Boolean);
      return {
        merchant_id: merchantId, tx_id: stableId("TX", statementId, key, String(occurrence)), statement_id: statementId, deal_id: dealId, account_id: accountId,
        date: t.date!, description: t.description, amount, direction: t.direction ?? "debit", pdf_section: t.section ?? "", pdf_page: t.page, check_number: t.check_number ?? "",
        category: LABEL[s.key], classification: LABEL[s.key], original_classification: LABEL[s.key], review_flag: flags.length ? `REVIEW: ${flags.join(" ")}` : "",
        extraction_confidence: t.confidence, source_text: t.source_text, created_at: now, updated_at: now, running_balance: t.running_balance,
      };
    });
    const { added, notFoundAgain } = matchExisting(existing, candidates);
    const dupChecks = duplicateChecks([...existing, ...added]);
    for (const d of dupChecks) errors.push(`Check ${d.num} appears ${d.rows.length} times (${d.rows.map((t) => Math.abs(t.amount).toFixed(2)).join(", ")}). ${d.sameAmount ? "Same amount: possible duplicate." : "Different amounts: kept as separate transactions; confirm against the PDF."}`);
    const used = new Set(existing.map((t) => t.tx_id));
    for (const t of added) { let n = 1; while (used.has(t.tx_id)) t.tx_id = stableId("TX", statementId, t.tx_id, String(++n)); used.add(t.tx_id); }

    const checks: StatementChecks = {
      statement_id: statementId,
      sections: x.summary_sections.map((s) => ({ label: s.label, sections: s.transaction_sections, count: s.count, amount: s.amount === null ? null : Math.abs(s.amount) })),
      daily_balances: Object.fromEntries(x.daily_balances.filter((d) => isDate(d.date)).map((d) => [d.date, d.balance])),
      bank_average_balance: x.bank_average_balance,
      summary_tx_count: x.summary_sections.length && x.summary_sections.every((s) => s.count !== null) ? x.summary_sections.reduce((a, s) => a + s.count!, 0) : null,
      extraction_warnings: [...errors, ...notFoundAgain.map((t) => `Stored row ${t.tx_id} (${t.date} ${t.description} ${t.amount}) was not found on reprocessing. It was kept.`)].slice(0, 200),
    };
    const statement: Statement = {
      merchant_id: merchantId, uploaded_at: prior?.uploaded_at || now, statement_id: statementId, deal_id: dealId, account_id: accountId, period_start: x.period_start, period_end: x.period_end,
      opening_balance: prior?.opening_balance ?? x.opening_balance, closing_balance: prior?.closing_balance ?? x.closing_balance,
      pdf_filename: prior?.pdf_filename || filename, drive_file_id: stored.id, drive_link: stored.link, page_count: x.page_count,
      tx_count: existing.length + added.length, status: "", processed_at: now, file_sha256: sha,
    };
    const priorChecks = joinChecks(await repo.find("Statement_Checks", { statement_id: statementId }), await repo.find("Daily_Balances", { statement_id: statementId }))[0];
    const merged = [...existing, ...added];
    const recon = reconcile(statement, merged, checks);
    // never let a reprocess damage a statement that already reconciles
    if (prior && added.length && reconcile(prior, existing, priorChecks).balance === "pass" && recon.balance !== "pass")
      throw new AppError(`Reprocessing found ${added.length} row(s) that would break an already reconciled statement. Nothing was changed.`, 409);

    if (!account) await repo.create("Accounts", [{ account_id: accountId, merchant_id: merchantId, bank_name: x.bank_name ?? "", account_last4: last4, account_holder: x.account_holder ?? "", created_at: now }]);
    statement.status = recon.status === "PASS" && !errors.length ? "extracted" : "needs review";
    // statement row first (as incomplete) so a partial failure is visible and a re-run completes it
    await repo.upsert("Statements", [{ ...statement, status: "processing" }]);
    await repo.create("Transactions", added);
    await repo.upsert("Statement_Checks", [{ ...fromChecks(checks), merchant_id: merchantId }]);
    await repo.upsert("Daily_Balances", Object.entries(checks.daily_balances).map(([date, balance]) => ({ balance_id: stableId("BAL", statementId, date), merchant_id: merchantId, account_id: accountId, statement_id: statementId, date, balance, created_at: now })), ["created_at"]);
    // rows that need a person: rejected by validation, or read with less than high confidence
    const review = (key: string, o: object) => ({ review_id: stableId("REV", statementId, key), merchant_id: merchantId, deal_id: dealId, statement_id: statementId, status: "open", created_at: now, ...o });
    await repo.create("Extraction_Reviews", [
      ...dupChecks.flatMap((d) => d.rows.map((t) => review(`dupcheck|${d.num}|${t.tx_id}`, { tx_id: t.tx_id, pdf_page: t.pdf_page ?? "", source_text: t.source_text, issue: `Check number ${d.num} appears more than once${d.sameAmount ? " with the same amount (possible duplicate)" : " with different amounts"}`, extracted_json: JSON.stringify({ date: t.date, description: t.description, amount: t.amount }) }))),
      ...rejected.map((r, i) => review(`rejected|${r.row.source_text}|${i}`, { pdf_page: r.row.page ?? "", source_text: r.row.source_text, issue: `Not saved: missing or invalid ${r.problem}`, extracted_json: JSON.stringify(r.row) })),
      ...added.filter((t) => t.extraction_confidence !== "high").map((t) => review(`low|${t.tx_id}`, { tx_id: t.tx_id, pdf_page: t.pdf_page ?? "", source_text: t.source_text, issue: "Low extraction confidence", extracted_json: JSON.stringify({ date: t.date, description: t.description, amount: t.amount }) })),
    ]);
    await repo.update("Statements", [{ id: statementId, set: { status: statement.status } }]);
    await audit(repo, actor, [{ merchant_id: merchantId, entity_type: "statement", entity_id: statementId, action: prior ? "reprocessed" : "extracted", new_value: `${added.length} added, ${existing.length} existing, ${errors.length} warning(s), ${recon.status}` }]);
    await finish(statement.status === "extracted" ? "completed" : "needs review", statementId, errors.join("\n"));
    return { filename, statementId, duplicate: false, added: added.length, alreadyPresent: candidates.length - added.length, warnings: checks.extraction_warnings, reconciliation: recon.status };
  } catch (e) {
    await finish("failed", "", e instanceof Error ? e.message : String(e)).catch(() => {});
    throw e;
  }
}
