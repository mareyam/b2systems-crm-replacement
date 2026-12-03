import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { columns } from "@/lib/google-sheets/schema";

describe("removeWhere", () => {
  it("deletes only the matching rows and keeps the others", async () => {
    const row = (tx_id: string, statement_id: string) => columns("Transactions").map((c) => (c === "tx_id" ? tx_id : c === "statement_id" ? statement_id : ""));
    const repo = new Repository(localSheetsClient(null, { Transactions: [columns("Transactions"), row("a", "S1"), row("b", "S2"), row("c", "S1")] }), 0);
    expect(await repo.removeWhere("Transactions", { statement_id: "S1" })).toBe(2);
    expect((await repo.list("Transactions")).map((r) => r.tx_id)).toEqual(["b"]);
    expect(await repo.removeWhere("Transactions", { statement_id: "none" })).toBe(0);
  });
});
