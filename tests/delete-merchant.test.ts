import { describe, expect, it } from "vitest";
import { Repository } from "@/lib/google-sheets/repository";
import { localSheetsClient } from "@/lib/google-sheets/local-client";
import { deleteDeal, deleteMerchant } from "@/lib/server/delete-merchant";

describe("delete merchant", () => {
  it("removes only that merchant, and only with the right name", async () => {
    const r = new Repository(localSheetsClient(null), 0);
    await r.setupSchema();
    for (const n of ["A", "B"]) {
      await r.create("Merchants", [{ merchant_id: `M${n}`, legal_name: `${n} LLC` }]);
      await r.create("Deals", [{ deal_id: `D${n}`, merchant_id: `M${n}` }]);
      await r.create("Statements", [{ statement_id: `S${n}`, deal_id: `D${n}` }]);
      await r.create("Transactions", [{ tx_id: `T${n}`, statement_id: `S${n}`, deal_id: `D${n}` }]);
    }
    await expect(deleteMerchant(r, "MA", "wrong", "t")).rejects.toThrow();
    await deleteMerchant(r, "MA", "a llc", "t");
    for (const tab of ["Merchants", "Deals", "Statements", "Transactions"] as const) {
      const rows = await r.list(tab);
      expect([tab, rows.length, JSON.stringify(rows).includes("MA\"") || JSON.stringify(rows).includes("DA\"")]).toEqual([tab, 1, false]);
    }
  });
});

describe("delete deal", () => {
  it("removes one deal and keeps the merchant and their other deal", async () => {
    const r = new Repository(localSheetsClient(null), 0);
    await r.setupSchema();
    await r.create("Merchants", [{ merchant_id: "M", legal_name: "M LLC" }]);
    for (const n of ["1", "2"]) {
      await r.create("Deals", [{ deal_id: `D${n}`, merchant_id: "M" }]);
      await r.create("Statements", [{ statement_id: `S${n}`, deal_id: `D${n}` }]);
      await r.create("Transactions", [{ tx_id: `T${n}`, statement_id: `S${n}`, deal_id: `D${n}` }]);
    }
    await deleteDeal(r, "D1", "t");
    expect([(await r.list("Merchants")).length, (await r.list("Deals")).map((d) => d.deal_id), (await r.list("Transactions")).map((t) => t.tx_id)]).toEqual([1, ["D2"], ["T2"]]);
  });
});
