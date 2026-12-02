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
import { MergeDeal } from "@/components/merge-deal";
import { ghlConfig, ghlConfigured } from "@/lib/server/ghl";
import { FunderMatches } from "@/components/funder-matches";
import { RevenueChart } from "@/components/revenue-chart";
import { buildChartSeries } from "@/lib/underwriting/series";
import { TxInfinite } from "@/components/tx-infinite";
import { buildTxRows } from "@/lib/server/tx-rows";
import { StatementViewer } from "@/components/statement-viewer";

const STEPS = [
  { key: "new submission", title: "New submission", desc: "We received your deal." },
  { key: "iso review", title: "ISO review", desc: "We may ask for missing or unclear information." },
  { key: "processing", title: "Processing", desc: "We process your documents and check the deal against funder criteria." },
  { key: "underwriting", title: "Underwriting", desc: "You submit the deal to the matched funders." },
  { key: "request contract", title: "Request contract", desc: "Waiting for the funder to send the contract.", off: true },
  { key: "contract", title: "Contract", desc: "Review the contract update and follow the merchant's signing progress.", off: true },
  { key: "final & stips", title: "Final & stips", desc: "Submit final requirements after the contract is signed.", off: true },
  { key: "deal won", title: "Deal won", desc: "The deal is funded." },
];
const TABS = ["summary", "periods", "accounts", "positions", "transactions", "statements"] as const;
const ago = (iso: string) => { const n = Math.floor((Date.now() - Date.parse(iso)) / 864e5); return Number.isFinite(n) ? (n <= 0 ? "today" : `${n} day${n === 1 ? "" : "s"} ago`) : "—"; };
const long = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

export default async function Deal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ panel?: string; tab?: string; tp?: string; tq?: string; ty?: string; stmt?: string; stab?: string; sq?: string }> }) {
  const { panel, tab = "summary", tp = "1", tq = "", ty = "", stmt, stab = "overview", sq = "" } = await searchParams;
  const d = await loadDeal(repo(), (await params).id);
  const history = (await repo().find("Deal_Status_History", { deal_id: d.deal.deal_id }).catch(() => [])) as unknown as { changed_at: string; old_status: string; new_status: string; changed_by: string; note: string }[];
  const [allDeals, allMerchants] = await repo().listMany(["Deals", "Merchants"]);
  const mname = new Map(allMerchants.map((x) => [x.merchant_id, x.legal_name]));
  const mergeOptions = allDeals.filter((x) => x.deal_id !== d.deal.deal_id && x.status !== "merged").map((x) => ({ id: x.deal_id, label: `${mname.get(x.merchant_id) ?? x.merchant_id} · ${x.deal_id}` }));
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
  const chartSeries = buildChartSeries(d.statements, d.transactions, d.recon.flatMap((r) => (r.checks ? [r.checks] : [])));
  const monthsN = Math.max(1, u.months.length);
  const nsfByMonth = new Map<string, number>(); for (const t of d.transactions) if (u.categories.get(t.tx_id) === "nsf") { const mo = u.monthOf.get(t.tx_id) ?? ""; nsfByMonth.set(mo, (nsfByMonth.get(mo) ?? 0) + 1); }
  const positionsN = d.positions.filter((p) => ["confirmed", "suspected"].includes(p.verification_status)).length;
  const dashParams: Record<string, string> = { deal: d.deal.deal_id, name: m.legal_name };
  const put = (k: string, v: number | null | undefined) => { if (v !== null && v !== undefined && Number.isFinite(v)) dashParams[k] = String(Math.round(v * 100) / 100); };
  put("revenue", g("true_monthly_revenue")); put("tib", m.time_in_business_months ? Number(m.time_in_business_months) / 12 : null); put("credit", Number(m.credit_score) || null);
  put("nsf", u.months.length ? Math.max(0, ...nsfByMonth.values()) : null); put("posMin", u.months.length ? positionsN : null); put("posMax", u.months.length ? positionsN : null);
  put("adb", g("average_daily_balance")); put("avgTx", d.transactions.length ? d.transactions.length / monthsN : null);
  const ghl = ghlConfig();
  const outreach = (await repo().find("Lender_Outreach", { deal_id: d.deal.deal_id }).catch(() => [])).filter((r) => r.status === "sent").sort((a, b) => a.sent_at.localeCompare(b.sent_at));
  const emailSetup = { dealId: d.deal.deal_id, from: ghl.from, configured: ghlConfigured(), sent: Object.fromEntries(outreach.map((r) => [r.lender_key, { at: r.sent_at, to: r.to_email }])),
    ctx: { legalName: m.legal_name, tradeName: m.trade_name ?? "", industry: m.industry, city: m.city ?? "", state: m.state, tibYears: m.time_in_business_months ? Number(m.time_in_business_months) / 12 : null, owner: m.owner, creditScore: m.credit_score,
      months: u.months, monthlyRevenue: g("true_monthly_revenue"), avgDailyBalance: g("average_daily_balance"), nsfCount: u.months.length ? g("nsf_count") : null, negativeDays: u.months.length ? g("negative_balance_days") : null,
      positions: d.positions.filter((p) => ["confirmed", "suspected"].includes(p.verification_status)).map((p) => ({ name: p.funder_name, payment: p.payment_amount, frequency: p.frequency, monthly: p.est_monthly_repayment })), senderName: ghl.senderName } };
  const maxBar = Math.max(1, ...u.monthly.flatMap((x) => [x.revenue, x.expenses]));
  const first = d.statements[0], last = d.statements[d.statements.length - 1];

  return <div className="dd">
    <nav className="dd-bc"><Link href="/deals">Deals</Link> <span>›</span> {m.legal_name}</nav>
    <div className="dd-toprow"><h1 className="dd-title">{m.legal_name}</h1><div className="dd-ctl"><StatusSelect url={url} value={d.deal.status} options={DEAL_STATUSES} extra={{ expectedUpdatedAt: d.deal.updated_at }} /><Link className="btn" href={tabLink("statements")}>Add statements</Link><Link className="btn" href={`/criteria/dashboard?${new URLSearchParams(dashParams)}`}>Send to Criteria Dashboard</Link>{d.deal.status !== "merged" && <MergeDeal dealId={d.deal.deal_id} options={mergeOptions} />}<Link className="btn" href={`${base}/report`}>Report</Link><ActionButton url={`${url}/analysis`} label="Run analysis and save" primary /></div></div>
    {d.deal.status === "merged" && <div className="dd-alert bad"><b>This deal was merged</b><span>{d.deal.source_ref}. Its statements and transactions now live in that deal; nothing was deleted.</span></div>}
    <div className="dd-grid">
      <section>
        <div className="dd-prog"><span>Steps</span>{!lost && <span>{cur + 1} of {STEPS.length}</span>}</div>
        <div className="dd-bar"><i style={{ width: `${lost ? 0 : ((cur + 0.5) / STEPS.length) * 100}%` }} /></div>
        {lost && <div className="dd-alert bad"><b>Closed as lost</b><span>This deal is in the Deal lost stage.</span></div>}
        {STEPS.map((s, i) => {
          const done = !lost && i < cur, now = !lost && i === cur;
          return <div key={s.key} className={`dd-step${now ? " now" : ""}${s.off ? " off" : ""}`} aria-disabled={s.off || undefined}>
            <div className="dd-sh"><span className={`dd-n${done ? " ok" : now ? " cur" : ""}`}>{done ? "✓" : i + 1}</span><div><b>{s.title}</b><span>{s.desc}</span></div>{s.off && <em className="dd-off" title="This stage is not built in this app yet">Unavailable</em>}</div>
            {now && s.key === "processing" && <div className="dd-body">
              {d.recon.some((r) => r.statement.status !== "extracted") && <div className="dd-alert"><i>!</i><div><b>{d.recon.filter((r) => r.statement.status !== "extracted").length} statement(s) need review</b><span>Open the deal workspace below to check flagged rows and reconciliation.</span></div><a className="btn" href="#workspace">Review</a></div>}
              {d.recon.length ? <ul className="dd-sts">{d.recon.map(({ statement: st, result: r }) => <li key={st.statement_id}><Link href={`${base}?stmt=${encodeURIComponent(st.statement_id)}&stab=overview`}><b>{st.pdf_filename || st.statement_id}</b></Link><span>{fmtDate(st.period_start)} – {fmtDate(st.period_end)} · {r.txCount} transactions</span><Badge>{st.status || "processing"}</Badge></li>)}</ul> : <p className="dd-notes" style={{ listStyle: "none", paddingLeft: 0 }}>No statements have been read yet.</p>}</div>}
            {now && s.key === "underwriting" && <div className="dd-body">
              <ul className="dd-notes"><li>We show the funders most likely to make an offer based on the data.</li><li>You choose which funders to submit to.</li><li>Funders may request additional information before making a decision.</li></ul>
              {eligible === 0 && <div className="dd-alert"><i>!</i><div><b>{d.matches.length ? "No eligible funders" : "No funder criteria recorded"}</b><span>{d.matches.length ? `None of the ${d.matches.length} funders in the Lenders tab is eligible on the recorded criteria. Consider closing the deal as lost.` : "Add funders to the Lenders tab to see matches."}</span></div>
                <ActionButton url={url} method="PATCH" body={{ status: "deal lost", expectedUpdatedAt: d.deal.updated_at }} label="Close as lost" /></div>}
              <div className="dd-tools"><div><span className="dd-sel">Match ▾</span><span className="dd-sel">Status ▾</span></div>
                <div><ActionButton url={url} method="PATCH" body={{ status: "deal lost", expectedUpdatedAt: d.deal.updated_at }} label="Close as lost" /><button className="btn" disabled title="Funder submission is not built yet">Submit funders</button></div></div>
              <div className="dd-meta"><span>{d.funderMatches.filter((f) => f.status === "Eligible").length} B2 System Lenders and {d.matches.filter((m) => m.status === "Eligible").length} of Alex's Lenders are eligible.</span><a className="link" href="#funder-matches">See funders matching your criteria ›</a></div></div>}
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
          <Link className="dd-more" href={tabLink("summary")}>More details</Link></div>
      </aside>
    </div>

    <FunderMatches b2={d.funderMatches} alex={d.matches} setup={emailSetup} />

    {(d.issues.length > 0 || d.reviews.some((r) => r.status === "open")) && <section className="dd-ws" id="needs-review"><Issues issues={d.issues} /><Reviews reviews={d.reviews} /></section>}

    {stmt && <StatementViewer d={d} base={base} stmt={stmt} stab={stab} sq={sq} ty={ty} />}
    {panel === "bank" && !stmt && <aside className="drawer dd-drawer"><Link href={base} className="x">✕</Link>
      <div className="dd-dh"><span className="ic">▦</span><div><small>FINANCIAL ANALYSIS</small><b>Bank analysis</b><span>{u.months.length} month{u.months.length === 1 ? "" : "s"} across {d.accounts.length} account{d.accounts.length === 1 ? "" : "s"} · {d.statements.length} statement period{d.statements.length === 1 ? "" : "s"}</span></div></div>
      <div className="dd-tabs">{TABS.map((t) => <Link key={t} href={tabLink(t)} className={tab === t ? "on" : ""}>{t[0].toUpperCase() + t.slice(1)}{counts[t] !== undefined && <em>{counts[t]}</em>}</Link>)}</div>
      {tab === "summary" && <>
        <div className="dd-box"><h4>Analysis coverage</h4><p>What was included in these calculated values.</p>
          <div className="dd-3"><div><small>STATEMENT PERIOD</small><b>{periodStart ? `${fmtDate(periodStart)} – ${fmtDate(periodEnd!)}` : "—"}</b></div><div><small>SOURCES</small><b>{d.statements.length} statements</b></div><div><small>RECONCILIATION</small><b className={allPass ? "gt" : "wt"}>{d.recon.length ? (allPass ? "All reconciled" : "Not all reconciled") : "—"}</b></div></div></div>
        <div className="dd-box"><h4>Financial snapshot</h4><p>Core capacity and account-health metrics from the statements.</p>
          <div className="dd-3"><div><small><i className="b" />AVG. TRUE REVENUE</small><b className="big">{money("true_monthly_revenue")}</b><span>Revenue after exclusions</span></div><div><small><i className="y" />AVG. MONTHLY EXPENSES</small><b className="big">{money("monthly_expenses")}</b><span>Statement debits</span></div><div><small><i className="g" />AVG. DAILY BALANCE</small><b className="big">{money("average_daily_balance")}</b><span>{d.statements.length} contributing statements</span></div></div>
          <div className="dd-4"><div><small>AVG. DEPOSITS / MONTH</small><b>{u.months.length ? Math.round((d.transactions.filter((t) => t.amount > 0).length / u.months.length) * 10) / 10 : "—"}</b></div><div><small>AVG. NEGATIVE DAYS</small><b>{g("negative_balance_days") ?? "—"}</b></div><div><small>AVG. NSF EVENTS</small><b>{u.months.length ? Math.round(((g("nsf_count") ?? 0) / u.months.length) * 10) / 10 : "—"}</b></div><div><small>AVG. LOW-BALANCE DAYS</small><b>{g("low_balance_days") ?? "—"}</b></div></div>
          <Link className="dd-all" href={`/underwriting${q}`}>View all metrics ›</Link></div>
        <div className="dd-box dd-chartbox"><RevenueChart series={chartSeries} />
          <div className="dd-mv"><b>Balance movement</b><span>Net change <b>{first && last ? fmt(d.recon.reduce((a, r) => a + (r.result.netChange ?? 0), 0)) : "—"}</b></span></div>
          <div className="dd-4"><div><small>STARTING BALANCE</small><b>{first ? fmt(first.opening_balance) : "—"}</b></div><div><small>TOTAL CREDITS</small><b>{fmt(d.recon.reduce((a, r) => a + r.result.totalCredits, 0))}</b></div><div><small>TOTAL DEBITS</small><b>{fmt(d.recon.reduce((a, r) => a + r.result.totalDebits, 0))}</b></div><div><small>ENDING BALANCE</small><b>{last ? fmt(last.closing_balance) : "—"}</b></div></div></div>
        <div className="dd-box"><h4>Active positions <em>{positions.length} detected</em></h4><p>Existing obligations detected in statements. Confirm them on Transaction Analysis.</p>
          <Table empty="None detected." head={["Position", "Payment", "Status"]} rows={positions.map((p) => [p.funder_name, `${fmt(p.payment_amount)} ${p.frequency}`, <Badge key="s">{p.verification_status}</Badge>])} /></div></>}
      {tab === "periods" && <div className="dd-box"><h4>Periods</h4><Table head={["Month", "Deposits", "True revenue", "Expenses", "Net"]} rows={u.monthly.map((x) => [x.month, fmt(x.deposits), fmt(x.revenue), fmt(x.expenses), fmt(x.net)])} empty="No periods yet." /></div>}
      {tab === "accounts" && <div className="dd-box"><h4>Accounts</h4><Table head={["Bank", "Account", "Holder"]} rows={d.accounts.map((a) => [a.bank_name, `•••• ${String(a.account_last4).padStart(4, "0")}`, a.account_holder])} empty="No accounts yet." /></div>}
      {tab === "positions" && <div className="dd-box"><h4>Positions</h4><Table head={["Funder", "Payment", "Est. monthly", "Confidence", "Status"]} rows={positions.map((p) => [p.funder_name, `${fmt(p.payment_amount)} ${p.frequency}`, fmt(p.est_monthly_repayment), p.confidence, <Badge key="s">{p.verification_status}</Badge>])} empty="None detected." /></div>}
      {tab === "transactions" && (() => {
        const { rows: first, total: found } = buildTxRows(d, { q: tq, ty, limit: 50 });
        return <div className="dd-box"><form action={base} className="sv-f"><input type="hidden" name="panel" value="bank" /><input type="hidden" name="tab" value="transactions" /><input name="tq" defaultValue={tq} placeholder="Search title or amount" /><select name="ty" defaultValue={ty}><option value="">All types</option><option value="credit">Credits</option><option value="debit">Debits</option></select><button hidden type="submit">Search</button></form>
          <div className="sv-n">{found} transaction{found === 1 ? "" : "s"}</div>
          <TxInfinite key={`${tq}|${ty}`} dealId={d.deal.deal_id} base={base} initial={first} total={found} q={tq} ty={ty} />
          {!found && <div className="dempty">No transactions{tq || ty ? " match" : " yet"}</div>}</div>;
      })()}
      {tab === "statements" && <div className="dd-box"><Uploader dealId={d.deal.deal_id} /><h4 style={{ marginTop: 18 }}>Statement periods</h4><p>Parsed account and period records from the uploaded bank statement PDFs.</p>
        {d.recon.map(({ statement: s, result: r }) => { const acc = d.accounts.find((x) => x.account_id === s.account_id); const inner = <><span className="ic">▦</span><div><b>{acc?.bank_name || "Bank"}</b><small>•••• {String(acc?.account_last4 ?? "").padStart(4, "0")} · {fmtDate(s.period_start)} – {fmtDate(s.period_end)}{s.drive_file_id ? " · open statement ›" : " · no PDF stored"}</small></div><span>{r.txCount} transactions</span><em className={r.status === "PASS" ? "g" : "w"} /></>; return <Link key={s.statement_id} className="dd-st link" href={`${base}?stmt=${encodeURIComponent(s.statement_id)}&stab=overview`}>{inner}</Link>; })}
        {!d.recon.length && <div className="dempty">No statements yet</div>}</div>}
    </aside>}
  </div>;
}
