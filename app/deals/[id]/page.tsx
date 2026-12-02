import Link from "next/link";
import { repo } from "@/lib/server/context";
import { loadDeal } from "@/lib/server/deals";
import { DEAL_STATUSES } from "@/lib/server/validation";
import { Reviews } from "@/components/reviews";
import { Badge, Issues, PageHeader, Panel, Table } from "@/components/ui";
import { ActionButton, StatusSelect } from "@/components/actions";
import { Uploader } from "@/components/upload";
import { fmt, fmtDate } from "@/lib/money";
export default async function Deal({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadDeal(repo(), (await params).id);
  const history = (await repo().find("Deal_Status_History", { deal_id: d.deal.deal_id }).catch(() => [])) as unknown as Record<string, string>[] as { changed_at: string; old_status: string; new_status: string; changed_by: string; note: string }[];
  const q = `?deal=${encodeURIComponent(d.deal.deal_id)}`, url = `/api/deals/${encodeURIComponent(d.deal.deal_id)}`;
  return <>
    <PageHeader title={d.merchant.legal_name} sub={<>{d.deal.deal_id} · <Link className="link" href={`/merchants/${d.merchant.merchant_id}`}>Merchant profile</Link></>}>
      <StatusSelect url={url} value={d.deal.status} options={DEAL_STATUSES} extra={{ expectedUpdatedAt: d.deal.updated_at }} />
    </PageHeader>
    <div className="bar">{[["transactions", "Transactions"], ["underwriting", "Underwriting"], ["lenders", "Lender matching"]].map(([h, l]) => <Link key={h} className="btn" href={`/${h}${q}`}>{l}</Link>)}<Link className="btn" href={`/deals/${encodeURIComponent(d.deal.deal_id)}/report`}>Report</Link><ActionButton url={`${url}/analysis`} label="Run analysis and save" primary /></div>
    <Panel title="Merchant information"><Table head={["Owner", "Industry", "State", "Address", "Contact"]} rows={[[d.merchant.owner, d.merchant.industry, d.merchant.state, d.merchant.address, [d.merchant.email, d.merchant.phone].filter(Boolean).join(" · ") || "—"]]} /></Panel>
    <Panel title="Bank accounts"><Table head={["Bank", "Account", "Holder"]} rows={d.accounts.map((a) => [a.bank_name, `•••• ${String(a.account_last4).padStart(4, "0")}`, a.account_holder])} /></Panel>
    <Issues issues={d.issues} />
    <Reviews reviews={d.reviews} />
    <Panel title="Status history"><Table head={["When", "From", "To", "By", "Note"]} rows={history.sort((a, b) => b.changed_at.localeCompare(a.changed_at)).map((h) => [h.changed_at, h.old_status || "—", h.new_status, h.changed_by, h.note])} empty="No status changes recorded yet." /></Panel>
    <Uploader dealId={d.deal.deal_id} />
    <Panel title="Statements"><Table head={["Period", "File", "Transactions", "Closing", "Processing", "Reconciliation"]} rows={d.recon.map(({ statement: s, result: r }) => [`${fmtDate(s.period_start)} – ${fmtDate(s.period_end)}`, s.drive_file_id ? <a key="a" className="link" href={`/api/statements/${s.statement_id}/pdf`} target="_blank">{s.pdf_filename}</a> : s.pdf_filename, r.txCount, fmt(s.closing_balance), <Badge key="p">{s.status}</Badge>, <Badge key="r">{r.status}</Badge>])} /></Panel>
    <Panel title="Processing log"><Table head={["Started", "Status", "Statement", "Errors / warnings"]} rows={d.jobs.slice(-10).reverse().map((j) => { const x = j as unknown as Record<string, string>; return [x.started_at, <Badge key="b">{x.status}</Badge>, x.statement_id, <span key="e" className="whitespace-pre-wrap">{x.error_message}</span>]; })} empty="No uploads yet." /></Panel>
  </>;
}
