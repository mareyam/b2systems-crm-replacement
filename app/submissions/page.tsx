import Link from "next/link";
import { after } from "next/server";
import { repo } from "@/lib/server/context";
import { ghlClient, ghlConfigured } from "@/lib/server/ghl";
import { syncRepliesOnce } from "@/lib/server/emails";
import { syncInboxOnce } from "@/lib/server/inbox";
import { AutoRefresh } from "@/components/auto-refresh";
import { board, stats } from "@/lib/server/submissions";
import { STATUSES, amount } from "@/lib/submissions/model";
import { FundedAmount } from "@/components/submission-forms";
import "./submissions.css";

export const dynamic = "force-dynamic";
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `$${Math.round(n).toLocaleString("en-US")}`);
const val = (v?: string) => (amount(v) ? usd(amount(v)) : v || "");

export default async function Submissions({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const f = await searchParams;
  after(async () => {
    if (ghlConfigured()) await syncRepliesOnce(repo(), ghlClient()).catch((e) => console.error("reply sync failed", e instanceof Error ? e.message : e));
    await syncInboxOnce(repo()).catch((e) => console.error("inbox sync failed", e instanceof Error ? e.message : e));
  });
  const { rows } = await board(repo());
  const shown = rows.filter((r) => (!f.month || r.date.startsWith(f.month)) && (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to) && (!f.lender || r.funder === f.lender) && (!f.status || (r.sum?.status ?? "Not sent") === f.status));
  const s = stats(shown), lenders = [...new Set(rows.map((r) => r.funder).filter(Boolean))].sort(), review = shown.reduce((a, r) => a + (r.sum?.review.length ?? 0), 0);
  const tiles: [string, string | number][] = [["Deals", s.deals], ["Submissions", s.submissions], ["Pending", s.pending], ["Approved", s.approved], ["Declined", s.declined], ["Approved amount", usd(s.approvedAmount)], ["Funded amount", usd(s.fundedAmount)], ["Monthly revenue", usd(s.revenue)], ["Approval rate", s.approvalRate === null ? "—" : `${s.approvalRate}%`], ["Funding conversion", s.conversion === null ? "—" : `${s.conversion}%`]];
  return <div className="sb"><AutoRefresh />
    <div className="sb-head"><h1>Submissions</h1><Link href="/submissions/sheet">Old Google Sheet view</Link></div>
    <div className="sb-tiles">{tiles.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
    <form className="sb-filter" action="/submissions">
      <input type="month" name="month" defaultValue={f.month} aria-label="Month" /><input type="date" name="from" defaultValue={f.from} aria-label="From" /><input type="date" name="to" defaultValue={f.to} aria-label="To" />
      <select name="lender" defaultValue={f.lender ?? ""} aria-label="Lender"><option value="">All lenders</option>{lenders.map((l) => <option key={l}>{l}</option>)}</select>
      <select name="status" defaultValue={f.status ?? ""} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
      <button>Filter</button><Link href="/submissions">Clear</Link></form>
    {review > 0 && <p>{review} update(s) need your review. Open the deal to confirm or reject.</p>}
    {shown.length ? [...new Set(shown.map((r) => r.deal_id))].map((id) => { const list = shown.filter((r) => r.deal_id === id), d = list[0], i = d.info;
      const facts = ([["Owner", i.owner], ["Email", i.email], ["Phone", i.phone], ["Months in business", i.months], ["Credit score", i.credit], ["Amount requested", val(i.requested)], ["Use of funds", i.use], ["Monthly revenue", d.revenue === null ? "" : usd(d.revenue)], ["Source", i.source]] as [string, string][]).filter(([, v]) => v);
      return <article className="sb-deal" key={id}>
        <div><h3><Link href={`/submissions/${encodeURIComponent(id)}`}>{d.merchant}</Link></h3>
          <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {i.files.length > 0 && <p className="sb-files">{i.files.map((x) => (x.link?.startsWith("http") ? <a key={x.name} href={x.link} target="_blank" rel="noreferrer">{x.name}</a> : <span key={x.name}>{x.name}</span>))}</p>}</div>
        <div className="sb-scroll"><table><thead><tr>{["Sent", "Funder", "Approved", "Declined", "Status", "Funded"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{list.map((r) => <tr key={r.submission_id || r.deal_id}><td>{r.date}</td><td>{r.funder || "—"}</td>
            <td>{r.sum?.approved ? [val(r.sum.values.offer_amount) || "Yes", r.sum.values.factor_rate, r.sum.values.term, [r.sum.values.payment, r.sum.values.frequency].filter(Boolean).join(" ")].filter(Boolean).join(" · ") : "—"}</td>
            <td>{r.sum?.declined ? r.sum.values.decline_reason || "No reason given" : "—"}</td>
            <td>{r.sum?.status ?? "Not sent"}{r.sum?.review.length ? <small> · needs review</small> : null}{r.note && <small className="sb-note">{r.note}</small>}</td>
            <td>{r.submission_id ? <FundedAmount submissionId={r.submission_id} value={r.sum?.funded ? val(r.sum.values.funded_amount) || "Yes" : ""} /> : "—"}</td></tr>)}</tbody></table></div>
      </article>; }) : <p className="dim">Nothing matches.</p>}
    {([["Lender performance", s.lenders], ["Monthly submissions and funding", s.months]] as const).map(([title, list]) => <section key={title}><h2>{title}</h2><div className="sb-scroll"><table><thead><tr>{["", "Submitted", "Approved", "Declined", "Funded amount"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{list.length ? list.map((x) => <tr key={x.key}><td>{x.key}</td><td>{x.sent}</td><td>{x.approved}</td><td>{x.declined}</td><td>{usd(x.funded)}</td></tr>) : <tr><td colSpan={5} className="dim">No submissions yet.</td></tr>}</tbody></table></div></section>)}
  </div>;
}
