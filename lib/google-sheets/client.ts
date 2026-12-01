export type Cell = string | number | boolean;
export interface CellUpdate { row: number; col: number; value: Cell } // zero-based, row 0 = header
/** Minimal surface the repository needs. Implemented by Google and by the local dev/test store. */
export interface SheetsClient {
  listTabs(): Promise<string[]>;
  read(tabs: string[]): Promise<Record<string, Cell[][]>>;
  append(tab: string, rows: Cell[][]): Promise<void>;
  update(tab: string, cells: CellUpdate[]): Promise<void>;
  addTab(tab: string, header: string[]): Promise<void>;
}
