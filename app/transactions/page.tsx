import { selectDeal, views } from "@/components/deal-picker";
import { Badge, PageHeader, Panel, Table } from "@/components/ui";
import { TransactionExplorer } from "@/components/transaction-explorer";
import { StatusSelect } from "@/components/actions";
import { recurringGroups } from "@/lib/funding/detect";
import { fmt, fmtDate, sum } from "@/lib/money";
export default async function Transactions({ searchParams }: { searchParams: Promise<{ deal?: string }> }) {
  const { picker, data } = await selectDeal("/transactions", (await searchParams).deal);
  if (!data) return <><PageHeader title="Transaction Analysis" />{picker}<div className="empty">Create a deal first.</div></>;
  const recurring = recurringGroups(data.transactions);
  return <><PageHeader title="Transaction Analysis" sub={data.merchant.legal_name} />{picker}
    <TransactionExplorer key={data.deal.deal_id} views={views(data)} transactions={data.transactions} />
    <div className="mt-6" />
    <Panel title="Potential funding positions" desc="Detected from recurring debits and names. A detection is not proof of a funding position; verify each one.">
      <Table empty="No potential positions detected." head={["Funder", "Payment", "Frequency", "Est. monthly", "Payments", "First", "Last", "Confidence", "Verification", "Notes"]} rows={data.positions.map((p) => [p.funder_name, fmt(p.payment_amount), p.frequency, fmt(p.est_monthly_repayment), p.payment_count, fmtDate(p.first_payment_date), fmtDate(p.last_payment_date), <Badge key="c">{p.confidence}</Badge>, <StatusSelect key="v" url={`/api/deals/${data.deal.deal_id}/positions`} value={p.verification_status} options={["unverified", "confirmed", "rejected"]} extra={{ positionId: p.position_id }} />, p.notes])} />
    </Panel>
    {(["credit", "debit"] as const).map((dir) => <Panel key={dir} title={dir === "credit" ? "Recurring deposits" : "Recurring withdrawals"}>
      <Table empty="None found." head={["Description", "Times", "Typical amount", "Total", "Pattern"]} rows={recurring.filter((g) => g.direction === dir).sort((a, b) => b.txs.length - a.txs.length).map((g) => [g.payee, g.txs.length, fmt(g.amount), fmt(sum(g.txs.map((t) => Math.abs(t.amount)))), g.frequency])} />
    </Panel>)}
  </>;
}
