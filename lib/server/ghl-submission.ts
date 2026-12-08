import type { DataStore } from "@/lib/data/store";
import { loadDeal } from "./deals";
import { referenceData } from "./reference";
import { effectiveCategory } from "@/lib/transactions/classify";
import { contractState } from "@/lib/deals/contract";
import { parseAmount } from "@/lib/outreach/template";

const KEY = "custom_objects.lender_submissions";
export type GhlCall = (method: string, path: string, body?: unknown) => Promise<{ ok: boolean; status: number; j: any }>;
export const ghlCall = (token = process.env.GHL_API_TOKEN ?? ""): GhlCall => async (method, path, body) => {
  const r = await fetch(`https://services.leadconnectorhq.com${path}`, { method, headers: { Authorization: `Bearer ${token}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) };
};

const money = (v: unknown) => { const n = typeof v === "number" ? v : v ? parseAmount(String(v)) : null; return n === null || !Number.isFinite(n) ? undefined : { currency: "default", value: n }; };
const num = (v: unknown) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? undefined : Number(v));
const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined);
const text = (v: unknown) => (Array.isArray(v) ? v.join("\n") : String(v ?? "")).trim() || undefined;

/** A unique stand-in for a refused phone or email. 555-01xx numbers and example.com are reserved for tests, so they reach nobody. */
export function dummyFor(field: string, submissionId: string) {
  const n = [...`${submissionId}:${field}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  if (/phone/.test(field)) return `+1${["202", "212", "305", "312", "404", "415", "512", "602", "617", "702"][n % 10]}55501${String(Math.floor(n / 10) % 100).padStart(2, "0")}`;
  return /email/.test(field) ? `dummyemail${String(n % 10000).padStart(4, "0")}@example.com` : null;
}

/** Everything we know about one submission (one deal, one funder), keyed by GoHighLevel field key. Unknown values are left out, never guessed. */
export async function submissionProperties(repo: DataStore, submissionId: string) {
  const sub = await repo.get("Lender_Submissions", submissionId);
  if (!sub) return null;
  const d = await loadDeal(repo, sub.deal_id);
  const m = d.merchant as unknown as Record<string, string>, deal = d.deal as unknown as Record<string, string>, u = d.underwriting;
  const [applicants, outreach, emails, log, subs, ref] = [await repo.find("Applicants", { merchant_id: sub.merchant_id }), await repo.find("Lender_Outreach", { deal_id: sub.deal_id, lender_key: sub.lender_key }), await repo.find("Emails", { submission_id: submissionId }), await repo.find("Audit_Log", { entity_id: sub.deal_id }), await repo.find("Lender_Submissions", { deal_id: sub.deal_id }), await referenceData(repo)];
  const owner = applicants[0], sent = outreach.filter((o) => o.status === "sent").sort((a, b) => a.sent_at.localeCompare(b.sent_at)), last = sent[sent.length - 1];
  const funder = ref.funders.find((f) => f.funder_id === sub.lender_key) as unknown as Record<string, string> | undefined;
  const rules = ref.lenders.find((l) => l.lender_id === sub.lender_key) as unknown as Record<string, unknown> | undefined;
  const fm = d.funderMatches.find((f) => f.funder_id === sub.lender_key);
  const lm = d.matches.find((x) => (x as unknown as { lender_id: string }).lender_id === sub.lender_key) as unknown as Record<string, unknown> | undefined;
  const received = emails.filter((e) => e.direction === "received").sort((a, b) => a.email_date.localeCompare(b.email_date));
  const has = u.months.length > 0, get = (name: string) => (has ? u.get(name) : null);
  // contract marks are recorded per deal, so they are only copied when the deal has a single funder
  const c = subs.length === 1 ? contractState(log as never, subs as never) : null;
  const both = c?.merchant_signed !== undefined && c?.funder_signed !== undefined;
  const props: Record<string, unknown> = {
    submission_id: submissionId, merchant_id: sub.merchant_id, funder_id: sub.lender_key, funding_deal_id: sub.deal_id,
    ghl_merchant_contact_id: sub.ghl_merchant_contact_id, ghl_funder_contact_id: sub.ghl_funder_contact_id, ghl_opportunity_id: sub.ghl_opportunity_id,
    funder_email: sub.funder_email || last?.to_email, submission_date: day(sub.submission_date || sent[0]?.sent_at), email_sent_date: day(sub.email_sent_date || sent[0]?.sent_at), response_date: day(sub.response_date),
    requested_amount: num(parseAmount(deal.requested_amount ?? "")),
    submission_status: received.length ? "response_received" : sent.length ? "submitted" : "selected",
    merchant_legal_business_name: m.legal_name, dba_name: m.trade_name, merchant_email: m.email, merchant_phone: m.phone, merchant_website: m.website,
    business_type_entity_type: m.entity_type, industry: m.industry, ein_masked: m.tax_id_last4 ? `**-***${m.tax_id_last4}` : "", business_start_date: day(m.incorporation_date), years_in_business: m.time_in_business_months ? Math.round((Number(m.time_in_business_months) / 12) * 10) / 10 : undefined,
    business_address: m.address, business_city: m.city, business_state: m.state, business_zip: m.zip, business_country: m.country,
    owner_full_name: owner ? `${owner.first_name} ${owner.last_name}`.trim() : m.owner, owner_date_of_birth: day(owner?.date_of_birth), owner_email: owner?.email, owner_phone: owner?.phone, owner_address: owner?.street_address, owner_city: owner?.city, owner_state: owner?.state, owner_zip: owner?.zip, owner_credit_score: num(owner?.credit_score || m.credit_score), owner_ownership_percentage: num(owner?.ownership_pct),
    merchant_first_name: owner?.first_name, merchant_last_name: owner?.last_name, merchant_full_name: owner ? `${owner.first_name} ${owner.last_name}`.trim() : m.owner,
    funder_company_name: sub.lender_name, funder_legal_name: funder?.legal_name, funder_website: funder?.website, funder_main_phone: funder?.phone, funder_main_email: funder?.submission_email || funder?.published_email, funder_address: funder?.address, funder_country: funder?.country, funder_representative_full_name: funder?.decision_maker, funder_representative_job_title: funder?.title,
    minimum_funding_amount: money(rules?.min_funding), maximum_funding_amount: money(rules?.max_funding), minimum_monthly_revenue: money(rules?.min_monthly_revenue), minimum_credit_score: num(rules?.min_credit_score ?? funder?.credit_score), minimum_time_in_business: text(rules?.min_time_in_business_months && `${rules.min_time_in_business_months} months`), minimum_average_daily_balance: money(rules?.min_avg_daily_balance), maximum_negative_days: num(rules?.max_negative_days), maximum_existing_positions: num(rules?.max_existing_positions), restricted_industries: text(rules?.restricted_industries || funder?.restricted_industries), accepted_states: text(rules?.allowed_states || funder?.states_any), restricted_states: text(funder?.states_none),
    bank_name: text([...new Set(d.accounts.map((a) => a.bank_name))].join(", ")), statement_start_date: day(d.statements.map((s) => s.period_start).filter(Boolean).sort()[0]), statement_end_date: day(d.statements.map((s) => s.period_end).sort().at(-1)), number_of_statement_months: has ? u.months.length : undefined,
    statement_document_urls: text(d.statements.map((s) => (s as unknown as { drive_link?: string }).drive_link).filter(Boolean)), transaction_count: has ? d.transactions.length : undefined, source_statement_ids: text(d.statements.map((s) => s.statement_id)),
    statement_review_status: has ? (u.metrics && d.transactions.some((t) => t.amount !== 0 && effectiveCategory(t) === "unclassified") ? "Incomplete / Manual Review Required" : d.recon.every((r) => r.result.status === "PASS") ? "Reconciled" : "Needs review") : undefined,
    unclassified_transaction_count: has ? d.transactions.filter((t) => t.amount !== 0 && effectiveCategory(t) === "unclassified").length : undefined,
    total_monthly_deposits: money(get("avg_monthly_deposits")), true_monthly_revenue: money(get("true_monthly_revenue")), average_monthly_true_revenue: money(get("true_monthly_revenue")), average_monthly_expenses: money(get("monthly_expenses")), average_daily_balance: money(get("average_daily_balance")), lowest_daily_balance: money(get("lowest_daily_balance")), highest_daily_balance: money(get("highest_daily_balance")), existing_loan_payments: money(get("debt_payments")), average_daily_deposits: money(get("avg_daily_deposits")), average_daily_withdrawals: money(get("avg_daily_withdrawals")), negative_balance_days: num(get("negative_balance_days")), nsf_count: num(get("nsf_count")), estimated_available_cash_flow: money(get("repayment_capacity")),
    calculation_date: has ? new Date().toISOString().slice(0, 10) : undefined,
    calculation_warnings: text([u.nonConsecutive && "Statement months are not consecutive.", u.partialMonths.length && "Some statements cover less than a full month.", has && u.months.length < 3 && `Only ${u.months.length} statement month(s).`].filter(Boolean)),
    match_status: fm?.status ?? text(lm?.status), match_criteria_passed: text(fm?.met ?? lm?.requirements_met), match_criteria_failed: text(fm?.notMet ?? lm?.requirements_not_met), match_explanation: text(fm ? [...fm.notes, ...fm.missing.map((x) => `Missing: ${x}`)] : lm?.match_reasons), match_date: new Date().toISOString().slice(0, 10),
    submission_method: sent.length ? "Email (GoHighLevel)" : undefined, submission_recipient: last?.to_email, submission_subject: last?.subject, submission_email_body: last?.body, submission_email_message_id: last?.ghl_message_id, submission_sent_by: last?.sent_by, submission_sent_at: day(last?.sent_at),
    total_emails_sent: emails.filter((e) => e.direction !== "received" && e.status !== "failed").length, total_emails_received: received.length, funder_response_received: received.length ? "yes" : "no", last_funder_response_date: day(received.at(-1)?.email_date), funder_response_summary: text(received.at(-1)?.body_text),
    overall_contract_status: c ? (both ? "fully_signed" : c.merchant_signed !== undefined || c.funder_signed !== undefined ? "partially_signed" : c.sent !== undefined ? "awaiting_merchant" : "not_started") : undefined,
    funder_signature_status: c ? (c.funder_signed !== undefined ? "reported_signed" : "not_signed") : undefined, merchant_signature_status: c ? (c.merchant_signed !== undefined ? "reported_signed" : "not_signed") : undefined,
    funder_signature_date: day(c?.funder_signed), merchant_signature_date: day(c?.merchant_signed), funder_contract_sent_date: day(c?.sent), fully_signed_status: c ? (both ? "yes" : "no") : undefined,
    external_application_deal_id: sub.deal_id, external_application_submission_id: submissionId, record_source: "Underwriting app", last_synchronization_date: new Date().toISOString().slice(0, 10), synchronization_status: "Synced",
  };
  return { sub, props: Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined && v !== null && v !== "")) };
}

/** Creates the GoHighLevel record for a submission, or updates the one it already has, and links its contacts and opportunity. */
export async function syncSubmission(repo: DataStore, submissionId: string, call: GhlCall = ghlCall(), loc = process.env.GHL_LOCATION_ID ?? "") {
  const built = await submissionProperties(repo, submissionId);
  if (!built) return null;
  const { sub, props } = built;
  const found = sub.ghl_record_id ? undefined : (await call("POST", `/objects/${KEY}/records/search`, { locationId: loc, page: 1, pageLimit: 20, query: submissionId })).j.records?.find((r: any) => r.properties?.submission_id === submissionId);
  let id: string = sub.ghl_record_id || found?.id || "";
  const created = !id;
  const send = () => (created ? call("POST", `/objects/${KEY}/records`, { locationId: loc, properties: { contract_status: "not_sent", funding_status: "pending", ...props } }) : call("PUT", `/objects/${KEY}/records/${id}?locationId=${loc}`, { properties: props }));
  let r = await send();
  // GoHighLevel refuses the whole record for one bad value (e.g. a made-up phone number): leave that field out, note it, and try again
  const skipped: string[] = [], dummies: string[] = [];
  for (let k = 0; k < 10 && r.status === 400; k++) {
    const name = / for ([A-Za-z0-9 /()-]+?)\./.exec(String(r.j?.message ?? ""))?.[1], field = name?.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!field || !(field in props)) break;
    const dummy = dummyFor(field, submissionId);
    if (dummy && props[field] !== dummy) { props[field] = dummy; dummies.push(name!); }
    else { delete props[field]; skipped.push(name!); }
    props.synchronization_error = [dummies.length && `DUMMY value used (real one refused): ${dummies.join(", ")}`, skipped.length && `Not saved, value refused: ${skipped.join(", ")}`].filter(Boolean).join(". ");
    r = await send();
  }
  id = id || r.j?.record?.id;
  if (!r.ok || !id) throw new Error(`GoHighLevel did not save ${submissionId}: ${r.status} ${JSON.stringify(r.j).slice(0, 300)}`);
  if (!sub.ghl_record_id) await repo.update("Lender_Submissions", [{ id: submissionId, set: { ghl_record_id: id } }]);
  const want: [string, string, string][] = [["lender_submission_merchant_contact", sub.ghl_merchant_contact_id, id], ["lender_submission_funder_contact", sub.ghl_funder_contact_id, id], ["lender_submission_opportunity", id, sub.ghl_opportunity_id]];
  if (want.some(([, a, b]) => a && b)) {
    const assoc = (await call("GET", `/associations/?locationId=${loc}&limit=100&skip=0`)).j.associations ?? [];
    // linking an existing pair again is refused by GoHighLevel, which is fine
    for (const [key, a, b] of want) { const aid = assoc.find((x: any) => x.key === key)?.id; if (aid && a && b) await call("POST", "/associations/relations", { locationId: loc, associationId: aid, firstRecordId: a, secondRecordId: b }); }
  }
  return { id, created, fields: Object.keys(props).length, skipped, dummies };
}

/** Sync that never breaks the action that triggered it; a failure is logged and can be retried by syncing again. */
export async function syncDealSubmissions(repo: DataStore, dealId: string, lenderKey?: string) {
  if (!process.env.GHL_API_TOKEN || !process.env.GHL_LOCATION_ID) return;
  try {
    for (const s of await repo.find("Lender_Submissions", { deal_id: dealId })) if (!lenderKey || s.lender_key === lenderKey) await syncSubmission(repo, s.submission_id);
  } catch (e) { console.error("lender submission sync failed", e instanceof Error ? e.message : e); }
}
