import { describe, expect, it } from "vitest";
import { suggest } from "@/lib/transactions/classify";
import { completing } from "@/lib/bank-statements/complete";
import type { Extraction } from "@/lib/bank-statements/extraction-schema";

describe("statement sorting and long statements", () => {
  it("sorts card sales, funder money and the business's own money", () => {
    const own = "ACME GLASS LLC";
    expect(suggest("Book Transfer B/O Customer= Paymentech LLC", 10, own).key).toBe("true_revenue");
    expect(suggest("Orig CO Name:Highlandhillcap", 10, own).key).toBe("mca_funding");
    expect(suggest("Zelle Payment From Acme Glass LLC Bac1", 10, own).key).toBe("transfer");
    expect(suggest("Zelle Payment To Acme Glass LLC Jpm1", -10, own).key).toBe("transfer");
    expect(suggest("Zelle Payment To Bob", -10, own).key).toBe("other_expense");
  });
  it("reads page by page when rows are missing", async () => {
    const row = (page: number) => ({ page }) as Extraction["transactions"][number];
    const base = { page_count: 4, warnings: ["cut off"], summary_sections: [{ label: "Deposits", count: 4 }, { label: "Ending Balance", count: 4 }] } as unknown as Extraction;
    const out = await completing(async (_p, _f, focus) => ({ ...base, transactions: !focus ? [row(1)] : /pages 1 to 2/.test(focus) ? [row(1), row(2)] : [row(3), row(4)] }))(Buffer.from(""), "a.pdf");
    expect([out.transactions.length, out.warnings]).toEqual([4, []]);
  });
});
