/**
 * Adds the merchant contact custom fields to GoHighLevel, in four folders, in order. Preview by default; --apply writes.
 * Only creates what is missing (matched by name inside our folder). Never renames, moves or deletes anything.
 */
import { FIELDS, FOLDERS } from "../lib/ghl/fields";
const token = process.env.GHL_API_TOKEN!, loc = process.env.GHL_LOCATION_ID!, apply = process.argv.includes("--apply");
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`https://services.leadconnectorhq.com${path}`, { method, headers: { Authorization: `Bearer ${token}`, Version: "2021-07-28", "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j };
};
type Existing = { id: string; name: string; parentId?: string; documentType?: string };
const list = async () => ((await call("GET", `/locations/${loc}/customFields?model=contact`)).j.customFields ?? []) as Existing[];
let all = await list();
const folderId = new Map<string, string>();
const v2 = (await call("GET", `/custom-fields/object-key/contact?locationId=${loc}`)).j as { folders?: { id: string; name: string }[] };
for (const name of FOLDERS) { const f = (v2.folders ?? []).find((x) => x.name === name); if (f) folderId.set(name, f.id); }
console.log("Folders:", FOLDERS.map((n) => `${n} ${folderId.has(n) ? "(exists)" : "(to create)"}`).join(" | "));
const missing = (name: string, parent?: string) => !all.some((x) => x.name === name && x.documentType !== "folder" && (parent ? x.parentId === parent : true));
const plan = FIELDS.filter((f) => !folderId.has(FOLDERS[f.folder]) || missing(f.name, folderId.get(FOLDERS[f.folder])));
console.log(`${plan.length} of ${FIELDS.length} fields to create:`); for (const f of plan) console.log(`  ${FOLDERS[f.folder]} › ${f.name} (${f.type})`);
if (!apply) { console.log("Preview only. Re-run with --apply."); process.exit(0); }

for (const name of FOLDERS) if (!folderId.has(name)) {
  const r = await call("POST", "/custom-fields/folder", { name, objectKey: "contact", locationId: loc });
  const id = r.j?.id ?? r.j?.customFieldFolder?.id ?? r.j?.folder?.id ?? r.j?.field?.id ?? r.j?.customFieldsFolder?.id;
  if (!r.ok || !id) { console.error(`Could not create folder "${name}": ${r.status} ${JSON.stringify(r.j).slice(0, 200)}`); process.exit(1); }
  folderId.set(name, id); console.log("Created folder", name);
}
let made = 0, failed = 0;
for (const [i, f] of FIELDS.entries()) {
  const parentId = folderId.get(FOLDERS[f.folder])!;
  if (!missing(f.name, parentId)) continue;
  const body = { name: f.name, dataType: f.type, model: "contact", parentId, position: i, ...(f.options ? { options: f.options } : {}) };
  let r = await call("POST", `/locations/${loc}/customFields`, body);
  // GHL already has a field with this internal key (for example its own City): keep our exact name, give it its own key
  if (!r.ok && /already exists/i.test(JSON.stringify(r.j))) r = await call("POST", `/locations/${loc}/customFields`, { ...body, fieldKey: `contact.crm_${f.key}` });
  if (r.ok) { made++; console.log("Created", f.name); } else { failed++; console.error(`FAILED ${f.name}: ${r.status} ${JSON.stringify(r.j).slice(0, 200)}`); }
}
console.log(`Done: ${made} created, ${failed} failed.`);
process.exit(failed ? 1 : 0);
