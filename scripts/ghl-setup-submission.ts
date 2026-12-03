/**
 * Creates the "Lender Submission" custom object in GoHighLevel, its fields, and its three associations
 * (merchant contact, funder contact, opportunity). Preview by default; --apply writes. Only creates what is missing; never edits or deletes.
 */
const token = process.env.GHL_API_TOKEN!, loc = process.env.GHL_LOCATION_ID!, apply = process.argv.includes("--apply");
const KEY = "custom_objects.lender_submissions";
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`https://services.leadconnectorhq.com${path}`, { method, headers: { Authorization: `Bearer ${token}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, status: r.status, j: (await r.json().catch(() => ({}))) as any };
};
type F = { key: string; name: string; type: string; options?: string[] };
// Submission ID is the object's main field (created with the object). Merchant/Funder/Deal ids are our sheet ids.
const FIELDS: F[] = [
  { key: "merchant_id", name: "Merchant ID", type: "TEXT" }, { key: "funder_id", name: "Funder ID", type: "TEXT" }, { key: "funding_deal_id", name: "Funding Deal ID", type: "TEXT" },
  { key: "ghl_merchant_contact_id", name: "GHL Merchant Contact ID", type: "TEXT" }, { key: "ghl_funder_contact_id", name: "GHL Funder Contact ID", type: "TEXT" }, { key: "ghl_opportunity_id", name: "GHL Opportunity ID", type: "TEXT" },
  { key: "funder_email", name: "Funder Email", type: "TEXT" },
  { key: "submission_date", name: "Submission Date", type: "DATE" }, { key: "email_sent_date", name: "Email Sent Date", type: "DATE" }, { key: "response_date", name: "Response Date", type: "DATE" },
  { key: "match_status", name: "Match Status", type: "TEXT" },
  { key: "requested_amount", name: "Requested Funding Amount", type: "NUMERICAL" }, { key: "offered_amount", name: "Offered Amount", type: "NUMERICAL" },
  { key: "term", name: "Term", type: "TEXT" }, { key: "factor_rate", name: "Factor Rate", type: "NUMERICAL" }, { key: "buy_rate", name: "Buy Rate", type: "NUMERICAL" }, { key: "commission", name: "Commission", type: "NUMERICAL" },
  { key: "contract_status", name: "Contract Status", type: "SINGLE_OPTIONS", options: ["Not Sent", "Sent", "Viewed", "Signed"] },
  { key: "funding_status", name: "Funding Status", type: "SINGLE_OPTIONS", options: ["Pending", "Approved / Funded", "Declined"] },
  { key: "decline_reason", name: "Decline Reason", type: "TEXT" },
];
const ASSOC = [
  { key: "lender_submission_merchant_contact", first: "Merchant Contact", second: "Lender Submissions", other: "contact" },
  { key: "lender_submission_funder_contact", first: "Funder Contact", second: "Lender Submissions", other: "contact" },
  { key: "lender_submission_opportunity", first: "Opportunity", second: "Lender Submissions", other: "opportunity" },
];
const fail = (what: string, r: { status: number; j: unknown }) => { console.error(`FAILED ${what}: ${r.status} ${JSON.stringify(r.j).slice(0, 400)}`); process.exit(1); };
const main = async () => {
  const objs = await call("GET", `/objects/?locationId=${loc}`);
  const have = (objs.j.objects ?? []).some((o: { key: string }) => o.key === KEY);
  console.log(`Object ${KEY}: ${have ? "exists" : "to create"}; ${FIELDS.length} fields; ${ASSOC.length} associations`);
  if (!apply) { console.log("Preview only. Re-run with --apply."); return; }
  if (!have) {
    const r = await call("POST", "/objects/", { locationId: loc, key: KEY, labels: { singular: "Lender Submission", plural: "Lender Submissions" }, description: "One record per merchant, funding deal and funder. The real record lives in our Lender_Submissions sheet.",
      primaryDisplayPropertyDetails: { name: "Submission ID", key: `${KEY}.submission_id`, dataType: "TEXT" } });
    if (!r.ok) fail("create object", r); console.log("Created object");
  }
  const meta = await call("GET", `/custom-fields/object-key/${KEY}?locationId=${loc}`);
  let folder = (meta.j.folders ?? [])[0]?.id as string | undefined;
  if (!folder) { const r = await call("POST", "/custom-fields/folder", { name: "Submission Details", objectKey: KEY, locationId: loc }); folder = r.j?.id ?? r.j?.folder?.id ?? r.j?.customFieldFolder?.id; if (!r.ok || !folder) fail("create folder", r); console.log("Created folder"); }
  const existing = new Set((meta.j.fields ?? []).map((f: { name: string }) => f.name));
  for (const f of FIELDS) {
    if (existing.has(f.name)) continue;
    const r = await call("POST", "/custom-fields/", { locationId: loc, objectKey: KEY, parentId: folder, name: f.name, dataType: f.type, fieldKey: `${KEY}.${f.key}`, ...(f.options ? { options: f.options.map((o) => ({ key: o.toLowerCase().replace(/\W+/g, "_"), label: o })) } : {}) });
    if (!r.ok) console.error(`FAILED field ${f.name}: ${r.status} ${JSON.stringify(r.j).slice(0, 300)}`); else console.log("Created field", f.name);
  }
  const assoc = await call("GET", `/associations/?locationId=${loc}&limit=100&skip=0`);
  const haveA = new Set((assoc.j.associations ?? []).map((a: { key: string }) => a.key));
  for (const a of ASSOC) {
    if (haveA.has(a.key)) continue;
    const r = await call("POST", "/associations/", { locationId: loc, key: a.key, firstObjectKey: a.other, firstObjectLabel: a.first, secondObjectKey: KEY, secondObjectLabel: a.second });
    if (!r.ok) console.error(`FAILED association ${a.key}: ${r.status} ${JSON.stringify(r.j).slice(0, 300)}`); else console.log("Created association", a.key);
  }
};
main();
