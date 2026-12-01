import { selectDeal } from "@/components/deal-picker";
import { Badge, PageHeader, Panel, Table } from "@/components/ui";
import { ActionButton } from "@/components/actions";
const list = (a: string[]) => (a.length ? <ul>{a.map((x) => <li key={x}>{x}</li>)}</ul> : "—");
export default async function Page({ searchParams }: { searchParams: Promise<{ deal?: string }> }) {
  const { picker, data: d } = await selectDeal("/lenders", (await searchParams).deal);
  if (!d) return <><PageHeader title="Lender Matching" />{picker}<div className="empty">Create a deal first.</div></>;
  return <><PageHeader title="Lender Matching" sub={d.merchant.legal_name}><ActionButton url={`/api/deals/${d.deal.deal_id}/analysis`} label="Run analysis and save" primary /></PageHeader>{picker}
    <p className="m mb-3">Results use only the criteria in the Lenders tab of the spreadsheet. Eligibility is not a funding approval.</p>
    {!d.matches.length ? <div className="panel"><h3>No lender criteria recorded</h3><p>The Lenders tab has no rows. Add one row per lender; leave a cell blank when the lender has no such requirement. Comma-separate industries and two-letter states.</p></div>
      : d.matches.map((m) => <Panel key={m.lender_id} title={m.lender_name}><p><Badge>{m.status}</Badge>{(m.min_funding || m.max_funding) && <span className="m ml-2">Funding range: {m.min_funding || "?"} – {m.max_funding || "?"}</span>}</p>
        <Table head={["Requirements met", "Requirements not met", "Missing / to review", "Reason for decision"]} rows={[[list(m.met), list(m.notMet), list(m.missing), list([...m.matchReasons, ...m.rejectionReasons])]]} />{m.source_note && <p className="m">Source: {m.source_note}</p>}</Panel>)}
  </>;
}
