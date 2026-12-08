import type { Extraction } from "./extraction-schema";
import type { Extractor } from "./types";

type Row = Extraction["transactions"][number];

/** Lines the statement's own summary box says there are (balance lines repeat the total, so they are left out). */
export const expectedRows = (x: Extraction) => x.summary_sections.filter((s) => !/balance/i.test(s.label)).reduce((a, s) => a + (s.count ?? 0), 0);

/** Combines two readings. A line seen in both is kept once; real repeats on one reading stay. */
function union(a: Row[], b: Row[]) {
  const key = (t: Row) => `${t.date}|${t.amount}|${t.direction}`;
  const left = new Map<string, number>();
  for (const t of a) left.set(key(t), (left.get(key(t)) ?? 0) + 1);
  return [...a, ...b.filter((t) => { const n = left.get(key(t)) ?? 0; if (n) left.set(key(t), n - 1); return !n; })];
}

/** A model can stop partway through a long statement. When rows are missing, read it again two pages at a time, then one. */
export function completing(extract: Extractor): Extractor {
  return async (pdf, filename) => {
    const first = await extract(pdf, filename);
    const want = expectedRows(first), pages = first.page_count ?? 0;
    if (first.transactions.length >= want || pages < 2) return first;
    const read = async (size: number) => (await Promise.all(Array.from({ length: Math.ceil(pages / size) }, async (_, i) => {
      const from = i * size + 1, to = Math.min(pages, from + size - 1);
      const part = await extract(pdf, filename, `For this request, return in "transactions" ONLY the rows printed on PDF pages ${from} to ${to}, every one of them, including the first and last row of each page. Rows on other pages are collected separately; do not warn about them.`);
      return part.transactions.filter((t) => t.page !== null && t.page >= from && t.page <= to);
    }))).flat();
    let rows = await read(2);
    if (rows.length < want) rows = union(rows, await read(1));
    if (rows.length < first.transactions.length) rows = first.transactions;
    const warnings = rows.length === want ? [] : [`INCOMPLETE: ${rows.length} of ${want} statement lines were read. Totals are not reliable until this is fixed.`];
    return { ...first, transactions: rows, warnings };
  };
}
