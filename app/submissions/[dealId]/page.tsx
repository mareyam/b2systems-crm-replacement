import Link from "next/link";
import { notFound } from "next/navigation";
import { repo } from "@/lib/server/context";
import { financials } from "@/lib/server/submissions";
import { AddUpdate, Review } from "@/components/submission-forms";
import { KINDS, amount, data, summarise, unique, type Kind } from "@/lib/submissions/model";
import "../submissions.css";

export const dynamic = "force-dynamic";
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `$${Math.round(n).toLocaleString("en-US")}`);
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
const Facts = ({ items }: { items: [string, string | number | null | undefined][] }) => <div className="sb-facts">{items.map(([k, v]) => <div key={k}><small>{k}</small>{v === null || v === undefined || v === "" ? "—" : v}</div>)}</div>;

export default async function SubmissionDeal({ params }: { params: Promise<{ dealId: string }> }) {
  const { dealId } = await params;
  const [deals, merchants, allSubs, allEvents, emails] = await repo().listMany(["Deals", "Merchants", "Lender_Submissions", "Submission_Events", "Emails"]);
  const deal = deals.find((d) => d.deal_id === dealId); if (!deal) notFound();
  const m = merchants.find((x) => x.merchant_id === deal.merchant_id), money = await financials(repo(), dealId);
  const subs = [...new Map(allSubs.filter((s) => s.deal_id === dealId).map((s) => [s.submission_id, s])).values()].map((s) => ({ s, sum: summarise(s, allEvents) }));
  const events = unique(allEvents.filter((e) => e.deal_id === dealId)).reverse();
  const mail = new Map(emails.map((e) => [e.email_id, e])), name = (id: string) => subs.find((x) => x.s.submission_id === id)?.s.lender_name ?? "";
  const months = m?.time_in_business_months || (m?.incorporation_date ? String(Math.max(0, Math.floor((Date.now() - Date.parse(m.incorporation_date)) / (30.44 * 864e5)))) : "");
  const balances = events.filter((e) => e.kind === "balance").map((e) => data(e) as Record<string, string>);
  const weak = [
    ...(money?.risks.map((r) => r.explanation) ?? []),
    ...(m?.credit_score && Number(m.credit_score) < 600 ? [`Credit score is ${m.credit_score} (under 600).`] : []),
    ...(money?.positions.length ? [`${money.positions.length} existing loan or advance payment(s) found.`] : []),
    ...subs.filter((x) => x.sum.declined && x.sum.values.decline_reason).map((x) => `${x.s.lender_name} declined: ${x.sum.values.decline_reason}`),
  ];
  return <div className="sb">
    <div className="sb-head"><div><Link href="/submissions">‹ Submissions</Link><h1>{m?.legal_name || dealId}</h1></div><Link href={`/deals/${encodeURIComponent(dealId)}`}>Open deal and statements</Link></div>
    <h2>Pre-qualification</h2><Facts items={[["Credit score", m?.credit_score], ["Time in business", months ? `${months} months` : ""], ["Industry", m?.industry], ["State", m?.state], ["Requested amount", amount(deal.requested_amount) ? usd(amount(deal.requested_amount)) : deal.requested_amount], ["Use of funds", deal.use_of_funds]]} />
    <h2>Revenue</h2><Facts items={[["Monthly revenue", usd(money?.revenue)], ["Monthly deposits", usd(money?.deposits)], ["Monthly expenses", usd(money?.expenses)], ["Average daily balance", usd(money?.balance)], ["Monthly debt payments", usd(money?.obligations)], ["NSF count", money?.nsf], ["Negative days", money?.negativeDays]]} />
    {money?.monthly.length ? <div className="sb-scroll"><table><thead><tr>{["Month", "Deposits", "Revenue", "Expenses"].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{money.monthly.map((x) => <tr key={x.month}><td>{x.month}</td><td>{usd(x.deposits)}</td><td>{usd(x.revenue)}</td><td>{usd(x.expenses)}</td></tr>)}</tbody></table></div> : null}
    <h2>Existing loans</h2>{money?.positions.length || balances.length ? <div className="sb-scroll"><table><thead><tr>{["Lender", "Payment", "How often", "Per month", "Balance left", "Checked"].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
      {money?.positions.map((p) => <tr key={p.position_id}><td>{p.funder_name}</td><td>{usd(p.payment_amount)}</td><td>{p.frequency}</td><td>{usd(p.est_monthly_repayment)}</td><td>—</td><td>{p.verification_status}</td></tr>)}
      {balances.map((b, i) => <tr key={i}><td>{b.loan_lender || "—"}</td><td>—</td><td>—</td><td>—</td><td>{b.balance || "—"}</td><td>typed in</td></tr>)}</tbody></table></div> : <p className="dim">None found.</p>}
    <h2>Weaknesses</h2>{weak.length ? <ul>{weak.map((w, i) => <li key={i}>{w}</li>)}</ul> : <p className="dim">None found.</p>}
    <h2>Submission history</h2>{subs.length ? <div className="sb-scroll"><table><thead><tr>{["Funder", "Sent", "Status", "Decision date", "Offer", "Decline reason", "Contract"].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{subs.map(({ s, sum }) => <tr key={s.submission_id}><td>{s.lender_name}</td><td>{day(s.email_sent_date)}</td><td>{sum.status}</td><td>{day(sum.decided)}</td>
      <td>{[sum.values.offer_amount, sum.values.factor_rate, sum.values.term, sum.values.payment, sum.values.frequency, sum.values.funded_amount && `funded ${sum.values.funded_amount}`].filter(Boolean).join(" · ") || "—"}</td><td>{sum.values.decline_reason || "—"}</td><td>{sum.contract}</td></tr>)}</tbody></table></div> : <p className="dim">Not sent to any funder yet.</p>}
    <h2>Daily notes</h2>
    {subs.map(({ s }) => <details key={s.submission_id}><summary>Add an update for {s.lender_name}</summary><AddUpdate submissionId={s.submission_id} /></details>)}
    {events.filter((e) => e.kind !== "none").length ? <ul>{events.filter((e) => e.kind !== "none").map((e) => <li key={e.event_id}>
      <small>{day(e.event_date)} · {name(e.submission_id)} · {e.source === "manual" ? `typed by ${e.actor}` : "from email"}{e.review_status === "rejected" ? " · rejected" : ""}</small><br />
      <b>{KINDS[e.kind as Kind] ?? e.kind}</b> {e.note}{e.next_action && <small> · Next: {e.next_action}</small>}
      {e.review_status === "needs review" && <Review submissionId={e.submission_id} eventId={e.event_id} />}
      {mail.get(e.email_id) && <details><summary>Show the email</summary><blockquote>{`From ${mail.get(e.email_id)!.from_email}\n${mail.get(e.email_id)!.subject}\n\n${mail.get(e.email_id)!.body_text}`}</blockquote></details>}</li>)}</ul> : <p className="dim">No updates yet.</p>}
  </div>;
}
