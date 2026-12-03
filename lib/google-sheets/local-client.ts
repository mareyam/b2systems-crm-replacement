import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Cell, SheetsClient } from "./client";

type Book = Record<string, Cell[][]>;
/** Offline stand-in with the same semantics, for explicit local mode and tests. file=null keeps it in memory. */
export function localSheetsClient(file: string | null, initial: Book = {}): SheetsClient & { book(): Promise<Book> } {
  let memory: Book = structuredClone(initial);
  let queue: Promise<unknown> = Promise.resolve();
  const load = async (): Promise<Book> => {
    if (!file) return memory;
    try { return JSON.parse(await readFile(file, "utf8")); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return {}; throw e; }
  };
  const mutate = (fn: (b: Book) => void) => {
    const next = queue.then(async () => {
      const b = await load(); fn(b);
      if (!file) { memory = b; return; }
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file + ".tmp", JSON.stringify(b)); await rename(file + ".tmp", file);
    });
    queue = next.catch(() => {});
    return next;
  };
  return {
    book: load,
    async listTabs() { return Object.keys(await load()); },
    async read(tabs) { const b = await load(); return Object.fromEntries(tabs.map((t) => [t, structuredClone(b[t] ?? [])])); },
    append: (tab, rows, _startRow) => mutate((b) => { if (!b[tab]) throw new Error(`Missing tab ${tab}`); b[tab].push(...structuredClone(rows)); }),
    update: (tab, cells) => mutate((b) => { for (const c of cells) { const r = (b[tab][c.row] ??= []); while (r.length < c.col) r.push(""); r[c.col] = c.value; } }),
    deleteRows: (tab, rows) => mutate((b) => { const gone = new Set(rows); b[tab] = (b[tab] ?? []).filter((_, i) => i === 0 || !gone.has(i)); }),
    addTab: (tab, header) => mutate((b) => { b[tab] ??= []; b[tab][0] = [...header]; }),
  };
}
