import { handle, actorOf } from "@/lib/server/api";
import { repo } from "@/lib/server/context";
import { requireSchema } from "@/lib/data/ready";
import { audit } from "@/lib/server/audit";
import { notFound } from "@/lib/server/errors";

/** DELETE: removes one statement and everything read from it (transactions, checks, daily balances, reconciliation, review items). The PDF in Drive is kept. */
export const DELETE = handle(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const r = repo(); await requireSchema(r);
  const id = (await ctx.params).id, s = await r.get("Statements", id);
  if (!s) throw notFound("Statement");
  const by = { statement_id: id };
  const counts = {
    transactions: await r.removeWhere("Transactions", by), checks: await r.removeWhere("Statement_Checks", by), balances: await r.removeWhere("Daily_Balances", by),
    reconciliation: await r.removeWhere("Reconciliation", by), reviews: await r.removeWhere("Extraction_Reviews", by), statement: await r.removeWhere("Statements", by),
  };
  await audit(r, actorOf(req), [{ merchant_id: s.merchant_id ?? "", entity_type: "statement", entity_id: id, action: "deleted", old_value: `${s.pdf_filename} ${s.period_start}..${s.period_end}`, new_value: `${counts.transactions} transactions removed` }]);
  return { deleted: id, ...counts };
});
