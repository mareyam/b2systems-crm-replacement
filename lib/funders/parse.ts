/** Minimal RFC-4180 CSV reader (quoted fields, doubled quotes, newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const yes = (v: string) => (/^(yes|true|1)$/i.test(v.trim()) ? "yes" : "no");

/** Maps the broker's funder-directory sheet to Funders rows by header name, so a re-ordered sheet still imports. */
export function parseFunders(rows: string[][]) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n.toLowerCase()));
  const idx = {
    name: col("funder"), active: col("active (toggle)", "active"), vetted: col("vetted"), trade: col("trade name (dba)"), legal: col("legal name"), entity: col("type of entity"),
    website: col("website"), method: col("submission method"), email: col("submission email"), phone: col("phone"), lang: col("languages"), address: col("address"), tier: col("tier"),
    funding: col("funding range"), term: col("term range"), country: col("country"), statesAny: col("state / region (is any of)"), statesNone: col("state / region (is none of)"),
    restricted: col("restricted industries"), entityRule: col("entity type operator"), entityTypes: col("entity type"), credit: col("credit score"), dm: col("decision maker"), title: col("title"),
    pub: col("email (published)"), pubStatus: col("email status"), source: col("source page"),
  };
  const warnings: string[] = [];
  if (idx.name < 0) throw new Error('Column "Funder" not found');
  const seen = new Set<string>();
  const out = rows.slice(1).filter((r) => (r[idx.name] ?? "").trim()).map((r) => {
    const g = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
    let id = `FND-${slug(g(idx.name))}`; if (seen.has(id)) id += `-${seen.size}`; seen.add(id);
    return { funder_id: id, name: g(idx.name), active: yes(g(idx.active)), vetted: g(idx.vetted), trade_name: g(idx.trade), legal_name: g(idx.legal), entity_type: g(idx.entity), website: g(idx.website),
      submission_method: g(idx.method), submission_email: g(idx.email), phone: g(idx.phone), languages: g(idx.lang), address: g(idx.address), tier: g(idx.tier), funding_range: g(idx.funding), term_range: g(idx.term),
      country: g(idx.country), states_any: g(idx.statesAny), states_none: g(idx.statesNone), restricted_industries: g(idx.restricted), entity_rule: g(idx.entityRule), entity_types: g(idx.entityTypes),
      credit_score: g(idx.credit), decision_maker: g(idx.dm), title: g(idx.title), published_email: g(idx.pub), email_status: g(idx.pubStatus), source_page: g(idx.source) };
  });
  for (const [k, v] of Object.entries(idx)) if (v < 0) warnings.push(`Column for "${k}" not found in the sheet`);
  return { funders: out, warnings };
}
