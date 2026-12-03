import type { Row } from "@/types";
import type { TabName } from "@/lib/google-sheets/schema";

/** What the application needs from a database. A PostgreSQL adapter implements this same interface. */
export interface DataStore {
  list(table: TabName): Promise<Row[]>;
  listMany(tables: TabName[]): Promise<Row[][]>;
  find(table: TabName, where: Partial<Row>): Promise<Row[]>;
  get(table: TabName, id: string): Promise<Row | undefined>;
  /** Inserts only records whose ID does not exist yet. */
  create(table: TabName, records: object[]): Promise<number>;
  update(table: TabName, changes: { id: string; set: object; expect?: Partial<Row> }[]): Promise<void>;
  /** Deletes every record whose columns equal `where`. Returns how many were removed. */
  removeWhere(table: TabName, where: Partial<Row>): Promise<number>;
  upsert(table: TabName, records: object[], preserve?: string[]): Promise<void>;
  schemaStatus(): Promise<{ tab: TabName; exists: boolean; rows: number; missing: string[]; header: string[] }[]>;
  setupSchema(): Promise<string[]>;
}
