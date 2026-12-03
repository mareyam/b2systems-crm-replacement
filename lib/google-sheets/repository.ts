import type { Row } from "@/types";
import { AppError } from "@/lib/server/errors";
import type { Cell, CellUpdate, SheetsClient } from "./client";
import { TABS, columns, type TabName } from "./schema";
import type { DataStore } from "@/lib/data/store";

const MAX_CELL = 49000; // Google limit is 50,000 characters
const NUMERIC = new Set("balance amount opening_balance closing_balance page_count tx_count pdf_page total_credits total_debits calculated_closing statement_closing difference net_change tx_count_extracted tx_count_pdf_summary payment_amount est_monthly_repayment payment_count attempts running_balance bank_average_balance summary_tx_count".split(" "));

/**
 * Centralised data access. Columns are addressed by header name, writes touch only the cells
 * being changed, and writes to a tab are serialised within this server process.
 * Google Sheets has no transactions: run a single app instance (see README).
 */
export class Repository implements DataStore {
  private locks = new Map<TabName, Promise<unknown>>();
  private cache = new Map<TabName, { at: number; values: Cell[][] }>();
  constructor(public client: SheetsClient, private ttlMs = 5000) {}

  private lock<T>(tab: TabName, fn: () => Promise<T>): Promise<T> {
    const next = (this.locks.get(tab) ?? Promise.resolve()).then(fn);
    this.locks.set(tab, next.catch(() => {}));
    return next;
  }
  private async values(tabs: TabName[], fresh = false) {
    const now = Date.now();
    const need = tabs.filter((t) => fresh || !this.cache.has(t) || now - this.cache.get(t)!.at > this.ttlMs);
    if (need.length) {
      let existing = new Set(await this.tabNames(false));
      if (need.some((t) => !existing.has(t))) existing = new Set(await this.tabNames(true));
      const read = await this.client.read(need.filter((t) => existing.has(t)));
      for (const t of need) this.cache.set(t, { at: now, values: read[t] ?? [] });
    }
    return tabs.map((t) => this.cache.get(t)!.values);
  }
  private names: { at: number; list: string[] } | null = null;
  private async tabNames(fresh: boolean) {
    if (fresh || !this.names || Date.now() - this.names.at > 60000) this.names = { at: Date.now(), list: await this.client.listTabs() };
    return this.names.list;
  }
  private toRows(values: Cell[][]): Row[] {
    const [header, ...body] = values;
    if (!header) return [];
    return body.filter((r) => r.some((c) => c !== "" && c !== undefined)).map((r) => Object.fromEntries(header.map((h, i) => [String(h), r[i] === undefined ? "" : String(r[i])])));
  }

  async list(tab: TabName): Promise<Row[]> { return (await this.listMany([tab]))[0]; }
  async listMany(tabs: TabName[]): Promise<Row[][]> {
    // a record row always has its ID; this skips free-form notes under the data (e.g. the live check block)
    return (await this.values(tabs)).map((v, i) => { const id = TABS[tabs[i]].id; return this.toRows(v).filter((r) => r[id] && (tabs[i] !== "Reconciliation" || r[id].startsWith("REC-"))); });
  }
  async find(tab: TabName, where: Partial<Row>) { return (await this.list(tab)).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)); }
  async get(tab: TabName, id: string) { return (await this.find(tab, { [TABS[tab].id]: id }))[0]; }

  private async header(tab: TabName, values: Cell[][], used: string[]) {
    const header = (values[0] ?? []).map(String);
    if (!header.length) throw new AppError(`Spreadsheet tab "${tab}" is missing. Run the setup in Settings.`, 409);
    const absent = used.filter((c) => !header.includes(c));
    if (absent.length) throw new AppError(`Tab "${tab}" is missing column(s): ${absent.join(", ")}. Run the setup in Settings.`, 409);
    return header;
  }
  private cell(column: string, v: unknown): Cell {
    if (v === null || v === undefined || v === "") return "";
    if (NUMERIC.has(column)) { const n = Number(v); if (!Number.isFinite(n)) throw new AppError(`Invalid number for ${column}`); return n; }
    const s = Array.isArray(v) ? v.join(",") : String(v);
    if (s.length > MAX_CELL) {
      if (column === "source_tx_ids" || column === "supporting_tx_ids") return s.slice(0, s.lastIndexOf(",", MAX_CELL)) + ",…truncated";
      throw new AppError(`Value for ${column} exceeds the Sheets cell limit`);
    }
    return s;
  }

  /** Appends only records whose ID is not present. Returns the number written. */
  create(tab: TabName, records: object[]): Promise<number> {
    if (!records.length) return Promise.resolve(0);
    const idCol = TABS[tab].id;
    return this.lock(tab, async () => {
      for (let attempt = 0; ; attempt++) {
        const [values] = await this.values([tab], true);
        const used = [...new Set(records.flatMap((r) => Object.entries(r).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([k]) => k)))];
        const header = await this.header(tab, values, used);
        const seen = new Set(this.toRows(values).map((r) => r[idCol]));
        const rows: Cell[][] = [];
        for (const rec of records as Record<string, unknown>[]) {
          const id = String(rec[idCol] ?? "");
          if (!id) throw new AppError(`${tab}: record without ${idCol}`);
          if (seen.has(id)) continue;
          seen.add(id);
          rows.push(header.map((h) => this.cell(h, rec[h])));
        }
        if (!rows.length) return records.length && attempt ? records.length : 0;
        try { await this.client.append(tab, rows, values.length + 1); return rows.length; }
        catch (e) { if (attempt >= 2) throw e; await new Promise((r) => setTimeout(r, 1000 * (attempt + 1))); } // re-read before retrying
        finally { this.cache.delete(tab); }
      }
    });
  }

  /** Updates named fields. `expect` rejects the write if a row changed since the caller read it. */
  update(tab: TabName, changes: { id: string; set: object; expect?: Partial<Row> }[]): Promise<void> {
    if (!changes.length) return Promise.resolve();
    const idCol = TABS[tab].id;
    return this.lock(tab, async () => {
      const [values] = await this.values([tab], true);
      const header = await this.header(tab, values, [...new Set(changes.flatMap((c) => Object.keys(c.set)))]);
      const at = header.indexOf(idCol);
      const index = new Map<string, number>();
      values.forEach((r, i) => { if (i) { const id = String(r[at] ?? ""); if (index.has(id)) index.set(id, -1); else index.set(id, i); } });
      const cells: CellUpdate[] = [];
      for (const c of changes) {
        const row = index.get(c.id);
        if (row === undefined) throw new AppError(`${tab} record ${c.id} not found`, 404);
        if (row < 0) throw new AppError(`${tab} has duplicate rows for ${c.id}; fix the sheet before editing`, 409);
        for (const [k, v] of Object.entries(c.expect ?? {}))
          if (String(values[row][header.indexOf(k)] ?? "") !== v) throw new AppError("This record was changed by someone else. Refresh and try again.", 409);
        for (const [k, v] of Object.entries(c.set)) {
          const col = header.indexOf(k), value = this.cell(k, v);
          if (String(values[row][col] ?? "") !== String(value)) cells.push({ row, col, value });
        }
      }
      try { await this.client.update(tab, cells); } finally { this.cache.delete(tab); }
    });
  }

  removeWhere(tab: TabName, where: Partial<Row>): Promise<number> {
    const keys = Object.entries(where);
    if (!keys.length) throw new AppError("removeWhere needs a condition", 400);
    return this.lock(tab, async () => {
      const [values] = await this.values([tab], true);
      const header = (values[0] ?? []).map(String), idAt = header.indexOf(TABS[tab].id);
      const rows = values.map((r, i) => i && String(r[idAt] ?? "") !== "" && keys.every(([k, v]) => String(r[header.indexOf(k)] ?? "") === v) ? i : 0).filter(Boolean);
      try { if (rows.length) await this.client.deleteRows(tab, rows); } finally { this.cache.delete(tab); }
      return rows.length;
    });
  }
  async upsert(tab: TabName, records: object[], preserve: string[] = []) {
    const idCol = TABS[tab].id;
    this.cache.delete(tab);
    const existing = new Set((await this.list(tab)).map((r) => r[idCol]));
    const recs = records as Record<string, unknown>[];
    await this.update(tab, recs.filter((r) => existing.has(String(r[idCol]))).map((r) => ({ id: String(r[idCol]), set: Object.fromEntries(Object.entries(r).filter(([k]) => k !== idCol && !preserve.includes(k))) })));
    await this.create(tab, recs.filter((r) => !existing.has(String(r[idCol]))));
  }

  /** What setup would change. Never removes or reorders anything. */
  async schemaStatus() {
    const tabs = Object.keys(TABS) as TabName[];
    const values = await this.values(tabs, true);
    return tabs.map((tab, i) => {
      const header = (values[i][0] ?? []).map(String);
      return { tab, exists: header.length > 0, rows: Math.max(0, values[i].length - 1), missing: columns(tab).filter((c) => !header.includes(c)), header };
    });
  }
  async setupSchema() {
    const done: string[] = [];
    for (const s of await this.schemaStatus()) {
      if (!s.exists) { await this.client.addTab(s.tab, columns(s.tab)); done.push(`Created tab ${s.tab}`); }
      else if (s.missing.length) { await this.client.update(s.tab, s.missing.map((value, i) => ({ row: 0, col: s.header.length + i, value }))); done.push(`Added ${s.missing.join(", ")} to ${s.tab}`); }
      this.cache.delete(s.tab);
    }
    this.names = null;
    return done;
  }
}
