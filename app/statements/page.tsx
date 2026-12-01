import { selectDeal, views } from "@/components/deal-picker";
import { PageHeader } from "@/components/ui";
import { TransactionExplorer } from "@/components/transaction-explorer";
import { Uploader } from "@/components/upload";
export default async function Statements({ searchParams }: { searchParams: Promise<{ deal?: string }> }) {
  const { picker, data } = await selectDeal("/statements", (await searchParams).deal);
  return <><PageHeader title="Bank Statements" />{picker}{data ? <><Uploader dealId={data.deal.deal_id} key={"u" + data.deal.deal_id} /><TransactionExplorer key={data.deal.deal_id} views={views(data)} transactions={data.transactions} initialTab="R" /></> : <div className="empty">Create a deal first.</div>}</>;
}
