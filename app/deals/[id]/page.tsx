import Link from "next/link";
import { repo } from "@/lib/server/context";
import { loadDeal } from "@/lib/server/deals";
import { DEAL_STATUSES } from "@/lib/server/validation";
import { stageOf } from "@/lib/deals/pipeline";
import { Reviews } from "@/components/reviews";
import { Badge, Issues, Panel, Table } from "@/components/ui";
import { ActionButton, StatusSelect } from "@/components/actions";
import { Uploader } from "@/components/upload";
import { fmt, fmtDate } from "@/lib/money";
import { labelOf } from "@/lib/transactions/classify";

const STEPS = [
  { key: "new submission", title: "New submission", desc: "We received your deal." },
  { key: "iso review", title: "ISO review", desc: "We may ask for missing or unclear information." },
  { key: "processing", title: "Processing", desc: "We process your documents and check the deal against funder criteria." },
  { key: "underwriting", title: "Underwriting", desc: "You submit the deal to the matched funders." },
  { key: "request contract", title: "Request contract", desc: "Waiting for the funder to send the contract." },
  { key: "contract", title: "Contract", desc: "Review the contract update and follow the merchant's signing progress." },
  { key: "final & stips", title: "Final & stips", desc: "Submit final requirements after the contract is signed." },
  { key: "deal won", title: "Deal won", desc: "The deal is funded." },
];
const TABS = ["summary", "periods", "accounts", "positions", "transactions", "statements"] as const;
const ago = (iso: string) => { const n = Math.floor((Date.now() - Date.parse(iso)) / 864e5); return Number.isFinite(n) ? (n <= 0 ? "today" : `${n} day${n === 1 ? "" : "s"} ago`) : "—"; };
const long = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default async function Deal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ panel?: string; tab?: string; tp?: string; tq?: string }> }) {
  const { panel, tab = "summary", tp = "1", tq = "" } = await searchParams;
  const d = await loadDeal(repo(), (await params).id);
  const history = (await repo().find("Deal_Status_History", { deal_id: d.deal.deal_id }).catch(() => [])) as unknown as { changed_at: string; old_status: string; new_status: string; changed_by: string; note: string }[];
  const id = encodeURIComponent(d.deal.deal_id), q = `?deal=${id}`, url = `/api/deals/${id}`, base = `/deals/${id}`;
  const u = d.underwriting, m = d.merchant, g = (n: string) => u.get(n);
  const stage = stageOf(d.deal.status), lost = stage.key === "deal lost";
  const cur = lost ? -1 : Math.max(0, STEPS.findIndex((s) => s.key === (stage.key === "offer" ? "underwriting" : stage.key)));
  const eligible = d.matches.filter((x) => x.status === "Eligible").length;
  const ranked = [...d.matches].sort((a, b) => (a.status === "Eligible" ? 0 : a.status.startsWith("Potentially") ? 1 : 2) - (b.status === "Eligible" ? 0 : b.status.startsWith("Potentially") ? 1 : 2) || a.lender_name.localeCompare(b.lender_name));
  const allPass = d.recon.length > 0 && d.recon.every((r) => r.result.status === "PASS");
  const positions = d.positions.filter((p) => p.verification_status !== "rejected");
  const periodStart = d.statements.map((s) => s.period_start).sort()[0], periodEnd = d.statements.map((s) => s.period_end).sort().pop();
  const tabLink = (t: string) => `${base}?panel=bank&tab=${t}`;
  const counts: Record<string, number | undefined> = { periods: u.months.length, accounts: d.accounts.length, positions: positions.length, transactions: d.transactions.length, statements: d.statements.length };
  const money = (n: string) => (g(n) === null ? "—" : fmt(g(n)!));
  const maxBar = Math.max(1, ...u.monthly.flatMap((x) => [x.revenue, x.expenses]));
  const first = d.statements[0], last = d.statements[d.statements.length - 1];

  return <div className="dd">
    <nav className="dd-bc"><Link href="/deals">Deals</Link> <span>›</span> {m.legal_name}</nav>
    <h1 className="dd-title">{m.legal_name}</h1>
    <div className="dd-grid">
      <section>
        <div className="dd-prog"><span>Steps</span>{!lost && <span>{cur + 1} of {STEPS.length}</span>}</div>
        <div className="dd-bar"><i style={{ width: `${lost ? 0 : ((cur + 0.5) / STEPS.length) * 100}%` }} /></div>
        {lost && <div className="dd-alert bad"><b>Closed as lost</b><span>This deal is in the Deal lost stage.</span></div>}
        {STEPS.map((s, i) => {
          const done = !lost && i < cur, now = !lost && i === cur;
          return <div key={s.key} className={`dd-step${now ? " now" : ""}`}>
            <div className="dd-sh"><span className={`dd-n${done ? " ok" : now ? " cur" : ""}`}>{done ? "✓" : i + 1}</span><div><b>{s.title}</b><span>{s.desc}</span></div></div>
            {now && s.key === "processing" && <div className="dd-body">
              {d.recon.some((r) => r.statement.status !== "extracted") && <div className="dd-alert"><i>!</i><div><b>{d.recon.filter((r) => r.statement.status !== "extracted").length} statement(s) need review</b><span>Open the deal workspace below to check flagged rows and reconciliation.</span></div><a className="btn" href="#workspace">Review</a></div>}
              {d.recon.length ? <ul className="dd-sts">{d.recon.map(({ statement: st, result: r }) => <li key={st.statement_id}>{st.drive_file_id ? <a href={`/api/statements/${st.statement_id}/pdf`} target="_blank" rel="noreferrer"><b>{st.pdf_filename || st.statement_id}</b></a> : <b>{st.pdf_filename || st.statement_id}</b>}<span>{fmtDate(st.period_start)} – {fmtDate(st.period_end)} · {r.txCount} transactions</span><Badge>{st.status || "processing"}</Badge></li>)}</ul> : <p className="dd-notes" style={{ listStyle: "none", paddingLeft: 0 }}>No statements have been read yet.</p>}</div>}
            {now && s.key === "underwriting" && <div className="dd-body">
              <ul className="dd-notes"><li>We show the funders most likely to make an offer based on the data.</li><li>You choose which funders to submit to.</li><li>Funders may request additional information before making a decision.</li></ul>
              {eligible === 0 && <div className="dd-alert"><i>!</i><div><b>{d.matches.length ? "No eligible funders" : "No funder criteria recorded"}</b><span>{d.matches.length ? `None of the ${d.matches.length} funders in the Lenders tab is eligible on the recorded criteria. Consider closing the deal as lost.` : "Add funders to the Lenders tab to see matches."}</span></div>
                <ActionButton url={url} method="PATCH" body={{ status: "deal lost", expectedUpdatedAt: d.deal.updated_at }} label="Close as lost" /></div>}
              <div className="dd-tools"><div><span className="dd-sel">Match ▾</span><span className="dd-sel">Status ▾</span></div>
                <div><ActionButton url={url} method="PATCH" body={{ status: "deal lost", expectedUpdatedAt: d.deal.updated_at }} label="Close as lost" /><button className="btn" disabled title="Funder submission is not built yet">Submit funders</button></div></div>
              <div className="dd-meta"><span>Showing {Math.min(ranked.length, 10)} of {ranked.length} funders</span><span>0 of {ranked.length} selected for submission</span></div>
              <div className="dd-ftable"><table><thead><tr><th>Rank</th><th>Name</th><th>Match</th><th>Reason</th></tr></thead><tbody>
                {ranked.slice(0, 10).map((x, k) => <tr key={x.lender_id}><td>{k + 1}</td><td><span className="mcell"><span className="av">{x.lender_name.charAt(0)}</span><span><b>{x.lender_name}</b></span></span></td><td><Badge>{x.status}</Badge></td><td className="m">{[...x.rejectionReasons, ...x.missing, ...x.matchReasons][0] ?? "—"}</td></tr>)}
              </tbody></table>{!ranked.length && <div className="dempty">No funders to show</div>}</div></div>}
          </div>; })}
      </section>
      <aside className="dd-side">
        <div className="dd-card"><div className="dd-mh"><span className="av">{m.legal_name.charAt(0)}</span><div><b>{m.legal_name}</b><small>{[m.state].filter(Boolean).join(", ") || "—"}</small><small>{m.industry}</small></div></div>
          <div className="dd-lab">Applicants</div>
          <Link className="dd-row" href={`/merchants/${m.merchant_id}`}><span className="av sm">{(m.owner || "?").charAt(0)}</span><div><b>{m.owner || "Not recorded"}</b><small>{m.email || "Primary applicant"}</small></div><i>›</i></Link>
          <div className="dd-lab">Deal ownership</div>
          <div className="dd-row"><span className="av sm">—</span><div><b>Unassigned</b><small>Deal owner is not tracked yet</small></div></div>
          <Link className="dd-row box" href={tabLink("summary")}><span className="ic">▦</span><div><b>Bank analysis</b><small><em className={allPass ? "g" : "w"} />{d.recon.length ? `${d.recon.filter((r) => r.result.status === "PASS").length} reconciled` : "No statements yet"}</small></div><i>›</i></Link>
          <div className="dd-row box"><span className="ic">◌</span><div><b>Communications</b><small>No communication channel available</small></div></div>
          <div className="dd-foot"><span>Created {long(d.deal.created_at)}</span><span>Processed {ago(d.deal.updated_at)}</span></div>
          <a className="dd-more" href="#workspace">More details</a></div>
      </aside>
    </div>

    <section id="workspace" className="dd-ws"><h2>Deal workspace</h2>
      <div className="bar"><StatusSelect url={url} value={d.deal.status} options={DEAL_STATUSES} extra={{ expectedUpdatedAt: d.deal.updated_at }} />
        {[["transactions", "Transactions"], ["underwriting", "Underwriting"], ["lenders", "Lender matching"]].map(([h, l]) => <Link key={h} className="btn" href={`/${h}${q}`}>{l}</Link>)}<Link className="btn" href={`${base}/report`}>Report</Link><ActionButton url={`${url}/analysis`} label="Run analysis and save" primary /></div>
      <Panel title="Merchant information"><Table head={["Owner", "Industry", "State", "Address", "Contact"]} rows={[[m.owner, m.industry, m.state, m.address, [m.email, m.phone].filter(Boolean).join(" · ") || "—"]]} /></Panel>
      <Panel title="Bank accounts"><Table head={["Bank", "Account", "Holder"]} rows={d.accounts.map((a) => [a.bank_name, `•••• ${String(a.account_last4).padStart(4, "0")}`, a.account_holder])} /></Panel>
      <Issues issues={d.issues} /><Reviews reviews={d.reviews} />
      <Panel title="Status history"><Table head={["When", "From", "To", "By", "Note"]} rows={[...history].sort((a, b) => b.changed_at.localeCompare(a.changed_at)).map((h) => [h.changed_at, h.old_status || "—", h.new_status, h.changed_by, h.note])} empty="No status changes recorded yet." /></Panel>
      <Uploader dealId={d.deal.deal_id} />
      <Panel title="Statements"><Table head={["Period", "File", "Transactions", "Closing", "Processing", "Reconciliation"]} rows={d.recon.map(({ statement: s, result: r }) => [`${fmtDate(s.period_start)} – ${fmtDate(s.period_end)}`, s.drive_file_id ? <a key="a" className="link" href={`/api/statements/${s.statement_id}/pdf`} target="_blank">{s.pdf_filename}</a> : s.pdf_filename, r.txCount, fmt(s.closing_balance), <Badge key="p">{s.status}</Badge>, <Badge key="r">{r.status}</Badge>])} /></Panel>
      <Panel title="Processing log"><Table head={["Started", "Status", "Statement", "Errors / warnings"]} rows={d.jobs.slice(-10).reverse().map((j) => { const x = j as unknown as Record<string, string>; return [x.started_at, <Badge key="b">{x.status}</Badge>, x.statement_id, <span key="e" className="whitespace-pre-wrap">{x.error_message}</span>]; })} empty="No uploads yet." /></Panel>
    </section>

    {panel === "bank" && <aside className="drawer dd-drawer"><Link href={base} className="x">✕</Link>
      <div className="dd-dh"><span className="ic">▦</span><div><small>FINANCIAL ANALYSIS</small><b>Bank analysis</b><span>{u.months.length} month{u.months.length === 1 ? "" : "s"} across {d.accounts.length} account{d.accounts.length === 1 ? "" : "s"} · {d.statements.length} statement period{d.statements.length === 1 ? "" : "s"}</span></div></div>
      <div className="dd-tabs">{TABS.map((t) => <Link key={t} href={tabLink(t)} className={tab === t ? "on" : ""}>{t[0].toUpperCase() + t.slice(1)}{counts[t] !== undefined && <em>{counts[t]}</em>}</Link>)}</div>
      {tab === "summary" && <>
        <div className="dd-box"><h4>Analysis coverage</h4><p>What was included in these calculated values.</p>
          <div className="dd-3"><div><small>STATEMENT PERIOD</small><b>{periodStart ? `${fmtDate(periodStart)} – ${fmtDate(periodEnd!)}` : "—"}</b></div><div><small>SOURCES</small><b>{d.statements.length} statements</b></div><div><small>RECONCILIATION</small><b className={allPass ? "gt" : "wt"}>{d.recon.length ? (allPass ? "All reconciled" : "Not all reconciled") : "—"}</b></div></div></div>
        <div className="dd-box"><h4>Financial snapshot</h4><p>Core capacity and account-health metrics from the statements.</p>
          <div className="dd-3"><div><small><i className="b" />AVG. TRUE REVENUE</small><b className="big">{money("true_monthly_revenue")}</b><span>Revenue after exclusions</span></div><div><small><i className="y" />AVG. MONTHLY EXPENSES</small><b className="big">{money("monthly_expenses")}</b><span>Statement debits</span></div><div><small><i className="g" />AVG. DAILY BALANCE</small><b className="big">{money("average_daily_balance")}</b><span>{d.statements.length} contributing statements</span></div></div>
          <div className="dd-4"><div><small>AVG. DEPOSITS / MONTH</small><b>{money("avg_monthly_deposits")}</b></div><div><small>NEGATIVE BALANCE DAYS</small><b>{g("negative_balance_days") ?? "—"}</b></div><div><small>NSF EVENTS</small><b>{g("nsf_count") ?? "—"}</b></div><div><small>LOW-BALANCE DAYS</small><b>{g("low_balance_days") ?? "—"}</b></div></div>
          <Link className="dd-all" href={`/underwriting${q}`}>View all metrics ›</Link></div>
        <div className="dd-box"><h4>Revenue and expenses</h4><p>Monthly true revenue and expenses from the statements.</p>
          {u.monthly.length ? <svg viewBox="0 0 560 190" className="dd-chart" role="img" aria-label="Monthly revenue and expenses">{[0, 0.5, 1].map((t) => <g key={t}><line x1="40" x2="556" y1={160 - t * 140} y2={160 - t * 140} stroke="#2c2f34" strokeDasharray="3 3" /><text x="0" y={164 - t * 140} fill="#9aa0a8" fontSize="9">{fmt(maxBar * t).replace(".00", "")}</text></g>)}
            {u.monthly.map((x, i) => { const w = 516 / u.monthly.length; return <g key={x.month}><rect x={40 + i * w + w / 2 - 22} y={160 - (x.revenue / maxBar) * 140} width="20" height={(x.revenue / maxBar) * 140} fill="#3b82f6" rx="2" /><rect x={40 + i * w + w / 2 + 2} y={160 - (x.expenses / maxBar) * 140} width="20" height={(x.expenses / maxBar) * 140} fill="#6b7280" rx="2" /><text x={40 + i * w + w / 2} y="180" textAnchor="middle" fill="#9aa0a8" fontSize="9">{x.month}</text></g>; })}</svg> : <div className="dempty">No data yet</div>}
          <div className="dd-leg"><span><i className="b" />True revenue</span><span><i className="y" />Expenses</span></div>
          <div className="dd-mv"><b>Balance movement</b><span>Net change <b>{first && last ? fmt(d.recon.reduce((a, r) => a + (r.result.netChange ?? 0), 0)) : "—"}</b></span></div>
          <div className="dd-4"><div><small>STARTING BALANCE</small><b>{first ? fmt(first.opening_balance) : "—"}</b></div><div><small>TOTAL CREDITS</small><b>{fmt(d.recon.reduce((a, r) => a + r.result.totalCredits, 0))}</b></div><div><small>TOTAL DEBITS</small><b>{fmt(d.recon.reduce((a, r) => a + r.result.totalDebits, 0))}</b></div><div><small>ENDING BALANCE</small><b>{last ? fmt(last.closing_balance) : "—"}</b></div></div></div>
        <div className="dd-box"><h4>Active positions <em>{positions.length} detected</em></h4><p>Existing obligations detected in statements. Confirm them on Transaction Analysis.</p>
          <Table empty="None detected." head={["Position", "Payment", "Status"]} rows={positions.map((p) => [p.funder_name, `${fmt(p.payment_amount)} ${p.frequency}`, <Badge key="s">{p.verification_status}</Badge>])} /></div></>}
      {tab === "periods" && <div className="dd-box"><h4>Periods</h4><Table head={["Month", "Deposits", "True revenue", "Expenses", "Net"]} rows={u.monthly.map((x) => [x.month, fmt(x.deposits), fmt(x.revenue), fmt(x.expenses), fmt(x.net)])} empty="No periods yet." /></div>}
      {tab === "accounts" && <div className="dd-box"><h4>Accounts</h4><Table head={["Bank", "Account", "Holder"]} rows={d.accounts.map((a) => [a.bank_name, `•••• ${String(a.account_last4).padStart(4, "0")}`, a.account_holder])} empty="No accounts yet." /></div>}
      {tab === "positions" && <div className="dd-box"><h4>Positions</h4><Table head={["Funder", "Payment", "Est. monthly", "Confidence", "Status"]} rows={positions.map((p) => [p.funder_name, `${fmt(p.payment_amount)} ${p.frequency}`, fmt(p.est_monthly_repayment), p.confidence, <Badge key="s">{p.verification_status}</Badge>])} empty="None detected." /></div>}
      {tab === "transactions" && (() => {
        const all = [...d.transactions].filter((t) => !tq || `${t.description} ${t.date} ${Math.abs(t.amount)}`.toLowerCase().includes(tq.toLowerCase())).sort((x, y) => x.date.localeCompare(y.date)), PER = 25;
        const pages = Math.max(1, Math.ceil(all.length / PER)), pg = Math.min(Math.max(1, Number(tp) || 1), pages), rows = all.slice((pg - 1) * PER, pg * PER);
        const link = (n: number) => `${base}?panel=bank&tab=transactions&tp=${n}${tq ? `&tq=${encodeURIComponent(tq)}` : ""}`;
        return <div className="dd-box"><h4>Transactions</h4><p>{d.transactions.length} transactions across {d.statements.length} statement{d.statements.length === 1 ? "" : "s"}.</p>
          <form action={base} className="dd-tsearch"><input type="hidden" name="panel" value="bank" /><input type="hidden" name="tab" value="transactions" /><input name="tq" defaultValue={tq} placeholder="Search description, date or amount…" /></form>
          <table className="dd-tx"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="r">Amount</th></tr></thead><tbody>
            {rows.map((t) => <tr key={t.tx_id}><td>{fmtDate(t.date)}</td><td title={t.description}>{t.description}{t.review_flag ? <small className="w">needs review</small> : null}</td><td><span className="cat">{labelOf(t)}</span></td><td className={`r ${t.amount > 0 ? "cr" : "db"}`}>{t.amount > 0 ? "+" : "−"}{fmt(Math.abs(t.amount))}</td></tr>)}</tbody></table>
          {!rows.length && <div className="dempty">No transactions{tq ? " match your search" : " yet"}</div>}
          <div className="dd-pg"><span>{all.length ? `${(pg - 1) * PER + 1}–${Math.min(pg * PER, all.length)} of ${all.length}` : "0"}</span><span>{pg > 1 && <Link href={link(pg - 1)}>‹ Previous</Link>}{pg < pages && <Link href={link(pg + 1)}>Next ›</Link>}</span></div></div>;
      })()}
      {tab === "statements" && <div className="dd-box"><h4>Statement periods</h4><p>Parsed account and period records from the uploaded bank statement PDFs.</p>
        {d.recon.map(({ statement: s, result: r }) => { const acc = d.accounts.find((x) => x.account_id === s.account_id); const inner = <><span className="ic">▦</span><div><b>{acc?.bank_name || "Bank"}</b><small>•••• {String(acc?.account_last4 ?? "").padStart(4, "0")} · {fmtDate(s.period_start)} – {fmtDate(s.period_end)}{s.drive_file_id ? " · open PDF ↗" : " · no PDF stored"}</small></div><span>{r.txCount} transactions</span><em className={r.status === "PASS" ? "g" : "w"} /></>; return s.drive_file_id ? <a key={s.statement_id} className="dd-st link" href={`/api/statements/${s.statement_id}/pdf`} target="_blank" rel="noreferrer">{inner}</a> : <div key={s.statement_id} className="dd-st">{inner}</div>; })}
        {!d.recon.length && <div className="dempty">No statements yet</div>}</div>}
    </aside>}
  </div>;
}
