import { DealSearch } from "./deal-search";
import { Issues } from "./ui";
import { repo } from "@/lib/server/context";
import { loadDeal } from "@/lib/server/deals";

/** Resolves ?deal= (defaulting to the first deal) for the cross-deal analysis pages. */
export async function selectDeal(base: string, requested?: string) {
  const [deals, merchants] = await repo().listMany(["Deals", "Merchants"]);
  const id = requested ?? deals[0]?.deal_id;
  const name = (m: string) => merchants.find((x) => x.merchant_id === m)?.legal_name ?? m;
  const search = <DealSearch base={base} selected={id} options={deals.map((d) => ({ dealId: d.deal_id, merchantId: d.merchant_id, merchant: name(d.merchant_id) }))} />;
  const data = id ? await loadDeal(repo(), id) : null;
  const picker = <>{search}{data && <Issues issues={data.issues} />}</>;
  return { picker, data };
}
export type DealData = Awaited<ReturnType<typeof loadDeal>>;
export const views = (d: DealData) => d.recon.map(({ statement, result, checks }) => {
  const a = d.accounts.find((x) => x.account_id === statement.account_id);
  return { statement, result, account: a ? `${a.bank_name || "Account"} •••• ${String(a.account_last4).padStart(4, "0")}` : statement.account_id, bankAverage: checks?.bank_average_balance ?? null, warnings: checks?.extraction_warnings ?? [] };
});
