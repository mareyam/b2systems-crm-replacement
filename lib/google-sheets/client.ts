export type Cell = string | number | boolean;
export interface CellUpdate { row: number; col: number; value: Cell } // zero-based, row 0 = header
/** Minimal surface the repository needs. Implemented by Google and by the local dev/test store. */
export interface SheetsClient {
  listTabs(): Promise<string[]>;
  read(tabs: string[]): Promise<Record<string, Cell[][]>>;
  /** `startRow` (1-based) is the first row after the last used one, so rows are never inserted above notes or formulas that sit below the data. */
  append(tab: string, rows: Cell[][], startRow?: number): Promise<void>;
  update(tab: string, cells: CellUpdate[]): Promise<void>;
  addTab(tab: string, header: string[]): Promise<void>;
  /** Removes whole rows (zero-based indexes, never row 0). Rows below move up. */
  deleteRows(tab: string, rows: number[]): Promise<void>;
}
