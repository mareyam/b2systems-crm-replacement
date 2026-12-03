/**
 * One-time backfill. For each Lender_Submissions row: finds its merchant contact, funder contact and opportunity (reusing every id that
 * already exists), then creates its "Lender Submission" record in GoHighLevel and links it. Preview by default; --apply writes.
 * Never merges or deletes contacts, never edits an existing contact or opportunity, never overwrites a filled sheet cell.
 */
import { Repository } from "../lib/google-sheets/repository";
import { googleSheetsClient } from "../lib/google-sheets/google-client";
import { ghlClient } from "../lib/server/ghl";
import { syncMerchantContact } from "../lib/server/ghl-contact";
import { upsertDealOpportunity } from "../lib/server/ghl-opportunity";
import { referenceData } from "../lib/server/reference";
import { parseAmount } from "../lib/outreach/template";

const apply = process.argv.includes("--apply"), token = process.env.GHL_API_TOKEN!, loc = process.env.GHL_LOCATION_ID!, KEY = "custom_objects.lender_submissions";
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`https://services.leadconnectorhq.com${path}`, { method, headers: { Authorization: `Bearer ${token}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, status: r.status, j: (await r.json().catch(() => ({}))) as any };
};
const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(llc|inc|corp|co|ltd|capital|funding|group|the)\b/g, "").replace(/[^a-z0-9]/g, "");
const day = (iso?: string) => (iso ?? "").slice(0, 10);

const main = async () => {
  const repo = new Repository(googleSheetsClient(process.env.GOOGLE_SPREADSHEET_ID!), 0), ghl = ghlClient();
  const [subs, deals, outreach] = [await repo.list("Lender_Submissions"), await repo.list("Deals"), await repo.list("Lender_Outreach")];
  const problems: string[] = [], plan: { sub: any; deal: any; merchant: any; funderContact: string; funderEmail: string; sentAt: string; otherContacts: string[] }[] = [];
  for (const sub of subs) {
    const deal = deals.find((d) => d.deal_id === sub.deal_id), merchant = deal && (await repo.get("Merchants", deal.merchant_id));
    if (!deal || !merchant) { problems.push(`${sub.submission_id}: deal or merchant not found`); continue; }
    if (sub.merchant_id !== deal.merchant_id) { problems.push(`${sub.submission_id}: submission merchant ${sub.merchant_id} is not the deal's merchant ${deal.merchant_id}`); continue; }
    const sent = outreach.filter((o) => o.deal_id === sub.deal_id && o.lender_key === sub.lender_key && o.status === "sent").sort((a, b) => (a.sent_at ?? "").localeCompare(b.sent_at ?? ""));
    const contacts = [...new Set(sent.map((o) => o.ghl_contact_id).filter(Boolean))];
    plan.push({ sub, deal, merchant, funderContact: sub.ghl_funder_contact_id || contacts[contacts.length - 1] || "", funderEmail: sub.funder_email || sent[sent.length - 1]?.to_email || "", sentAt: sent[0]?.sent_at ?? "", otherContacts: contacts.slice(0, -1) });
  }
  console.log("== MAPPING (each submission must show the right merchant, deal and funder) ==");
  for (const p of plan) {
    const owner = (await repo.find("Applicants", { merchant_id: p.merchant.merchant_id }))[0];
    console.log(`${p.sub.submission_id}\n   merchant : ${p.merchant.legal_name} (${p.merchant.merchant_id}) | GHL contact: ${p.merchant.ghl_contact_id || `NONE (owner email ${owner?.email ? "yes" : "no"}, phone ${owner?.phone ? "yes" : "no"})`}\n   deal     : ${p.deal.deal_id} | opportunity: ${p.deal.ghl_opportunity_id || "NONE (will be created)"}\n   funder   : ${p.sub.lender_name} (${p.sub.lender_key}) | GHL contact: ${p.funderContact || "NONE"} | email ${p.funderEmail}${p.otherContacts.length ? `\n   NOTE: other funder contacts were also used for this deal and funder: ${p.otherContacts.join(", ")}` : ""}`);
    if (!p.funderContact) problems.push(`${p.sub.submission_id}: no funder GHL contact id saved`);
    if (p.funderContact && (await repo.list("Merchants")).some((m) => m.ghl_contact_id === p.funderContact)) problems.push(`${p.sub.submission_id}: the funder contact ${p.funderContact} is also a MERCHANT contact (merged by email), so it must not be linked`);
    if (!p.merchant.ghl_contact_id && !(owner?.email || owner?.phone)) problems.push(`${p.sub.submission_id}: merchant has no GHL contact and the owner has no email or phone, so none can be made`);
  }
  // does the same funder appear under an FND id and an LND id?
  const ref = await referenceData(repo), groups = new Map<string, string[]>();
  for (const f of ref.funders) groups.set(norm(String(f.name)), [...(groups.get(norm(String(f.name))) ?? []), `${f.funder_id} "${f.name}"`]);
  for (const l of ref.lenders) groups.set(norm(l.lender_name), [...(groups.get(norm(l.lender_name)) ?? []), `${l.lender_id} "${l.lender_name}"`]);
  const dup = [...groups.entries()].filter(([k, v]) => k && v.some((x) => x.startsWith("FND")) && v.some((x) => x.startsWith("LND")));
  console.log(`\n== POSSIBLE SAME FUNDER UNDER FND AND LND IDS: ${dup.length} (not merged) ==`);
  const used = new Set(plan.map((p) => norm(p.sub.lender_name)));
  for (const [k, v] of dup.filter(([k]) => used.has(k))) console.log("  in our submissions:", v.join("  <->  "));
  for (const [, v] of dup.slice(0, 15)) console.log("  ", v.join("  <->  "));
  if (problems.length) { console.log("\n== PROBLEMS =="); problems.forEach((x) => console.log(" -", x)); }
  if (!apply) { console.log("\nPreview only. Nothing was written. Re-run with --apply."); return; }
  const bad = new Set(problems.map((x) => x.split(":")[0])); if (bad.size) console.log(`\nSkipping ${[...bad].join(", ")} (see PROBLEMS). Applying the rest.`);

  const assoc = (await call("GET", `/associations/?locationId=${loc}&limit=100&skip=0`)).j.associations as { id: string; key: string }[];
  const aid = (k: string) => assoc.find((a) => a.key === k)?.id;
  const existing = (await call("POST", `/objects/${KEY}/records/search`, { locationId: loc, page: 1, pageLimit: 100, query: "" })).j.records ?? [];
  console.log(`\n== APPLYING ==  (${existing.length} Lender Submission records already in GHL)`);
  for (const p of plan.filter((x) => !bad.has(x.sub.submission_id))) {
    let mc = p.merchant.ghl_contact_id as string;
    if (!mc) { const r = await syncMerchantContact(repo, ghl, p.merchant.merchant_id); if (!("id" in r)) { console.error(`${p.sub.submission_id}: ${r.skipped}`); continue; } mc = r.id; console.log("  merchant contact created", mc); }
    const opp = await upsertDealOpportunity(repo, ghl, p.deal.deal_id, mc, false);
    if (!("id" in opp)) { console.error(`${p.sub.submission_id}: opportunity ${opp.skipped}`); continue; }
    console.log(`  ${p.deal.deal_id} opportunity ${opp.id} (${opp.created ? "created" : "reused"})`);
    let rec = p.sub.ghl_record_id as string || existing.find((r: any) => r.properties?.submission_id === p.sub.submission_id)?.id;
    if (!rec) {
      const amount = parseAmount(p.deal.requested_amount ?? "");
      const props: Record<string, unknown> = { submission_id: p.sub.submission_id, merchant_id: p.sub.merchant_id, funder_id: p.sub.lender_key, funding_deal_id: p.sub.deal_id, ghl_merchant_contact_id: mc, ghl_funder_contact_id: p.funderContact, ghl_opportunity_id: opp.id,
        funder_email: p.funderEmail, contract_status: "Not Sent", funding_status: "Pending", ...(day(p.sentAt) ? { submission_date: day(p.sentAt), email_sent_date: day(p.sentAt) } : {}), ...(amount !== null ? { requested_amount: amount } : {}) };
      const r = await call("POST", `/objects/${KEY}/records`, { locationId: loc, properties: props });
      rec = r.j?.record?.id; if (!r.ok || !rec) { console.error(`  FAILED record ${p.sub.submission_id}: ${r.status} ${JSON.stringify(r.j).slice(0, 300)}`); continue; }
      console.log(`  ${p.sub.submission_id} GHL record created ${rec}`);
    } else console.log(`  ${p.sub.submission_id} GHL record reused ${rec}`);
    const link = async (key: string, first: string, second: string) => {
      const id = aid(key); if (!id) return console.error(`  association ${key} missing`);
      const r = await call("POST", "/associations/relations", { locationId: loc, associationId: id, firstRecordId: first, secondRecordId: second });
      console.log(`   linked ${key}: ${r.ok ? "ok" : `${r.status} ${JSON.stringify(r.j).slice(0, 200)}`}`);
    };
    await link("lender_submission_merchant_contact", mc, rec); await link("lender_submission_funder_contact", p.funderContact, rec); await link("lender_submission_opportunity", rec, opp.id);
    // fill only empty sheet cells
    const set: Record<string, string> = { ghl_merchant_contact_id: mc, ghl_funder_contact_id: p.funderContact, ghl_opportunity_id: opp.id, ghl_record_id: rec, funder_email: p.funderEmail, submission_date: day(p.sentAt), email_sent_date: day(p.sentAt), requested_amount: String(parseAmount(p.deal.requested_amount ?? "") ?? ""), contract_status: "Not Sent", funding_status: "Pending" };
    const fill = Object.fromEntries(Object.entries(set).filter(([k, v]) => v && !p.sub[k]));
    if (Object.keys(fill).length) await repo.update("Lender_Submissions", [{ id: p.sub.submission_id, set: fill }]);
  }
};
main();
