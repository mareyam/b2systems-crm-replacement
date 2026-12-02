import Link from "next/link";
import type { loadDeal } from "@/lib/server/deals";
import { fmt, fmtDate } from "@/lib/money";
import { TxList } from "./tx-list";
import { Badge } from "./ui";

type Deal = Awaited<ReturnType<typeof loadDeal>>;
const month = (iso: string) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "—");

/** Full-screen viewer in the same tab: the PDF on the left, this statement's overview, transactions and the other statements on the right. */
export function StatementViewer({ d, base, stmt, stab, sq, ty }: { d: Deal; base: string; stmt: string; stab: string; sq: string; ty: string }) {
  const row = d.recon.find((r) => r.statement.statement_id === stmt);
  const close = `${base}?panel=bank&tab=statements`;
  if (!row) return <div className="sv"><div className="sv-h"><b>Statement not found</b><Link href={close} className="sv-x">✕</Link></div></div>;
  const s = row.statement, r = row.result, a = d.accounts.find((x) => x.account_id === s.account_id), bank = a?.bank_name || "Unknown", last = String(a?.account_last4 ?? "").padStart(4, "0");
  const here = (t: string, extra = "") => `${base}?stmt=${encodeURIComponent(stmt)}&stab=${t}${extra}`;
  const txs = d.transactions.filter((t) => t.statement_id === stmt).filter((t) => (!ty || (ty === "credit" ? t.amount > 0 : t.amount < 0)) && (!sq || `${t.description} ${Math.abs(t.amount)}`.toLowerCase().includes(sq.toLowerCase()))).sort((x, y) => y.date.localeCompare(x.date));
  const all = d.transactions.filter((t) => t.statement_id === stmt).length;
  const warnings = row.checks?.extraction_warnings ?? [];
  const Tab = ({ id, label, n }: { id: string; label: string; n?: number }) => <Link href={here(id)} className={stab === id ? "on" : ""}>{label}{n !== undefined && <em>{n}</em>}</Link>;
  return <div className="sv" role="dialog" aria-label="Statement">
    <div className="sv-h"><span className="sv-bank">▦</span><div><b>{bank}</b><small>•••• {last} · {fmtDate(s.period_start)} – {fmtDate(s.period_end)}</small></div><Link href={close} className="sv-x" aria-label="Close">✕</Link></div>
    <div className="sv-b">
      <div className="sv-pdf">{s.drive_file_id ? <iframe src={`/api/statements/${encodeURIComponent(stmt)}/pdf`} title="Statement PDF" /> : <div className="dempty">No PDF is stored for this statement.</div>}</div>
      <aside className="sv-p">
        <div className="sv-tabs"><Tab id="overview" label="Overview" /><Tab id="transactions" label="Transactions" n={all} /><Tab id="statements" label="Statements" n={d.recon.length} /></div>
        {stab === "overview" && <div className="sv-ov">
          <div className="dd-3"><div><small>OPENING BALANCE</small><b className="big">{fmt(s.opening_balance)}</b></div><div><small>TOTAL CREDITS</small><b className="big">{fmt(r.totalCredits)}</b></div><div><small>TOTAL DEBITS</small><b className="big">{fmt(r.totalDebits)}</b></div></div>
          <div className="dd-3"><div><small>CLOSING BALANCE</small><b className="big">{fmt(s.closing_balance)}</b></div><div><small>TRANSACTIONS</small><b className="big">{r.txCount}</b></div><div><small>RECONCILIATION</small><b className={r.status === "PASS" ? "gt" : "wt"}>{r.status}</b></div></div>
          <div className="dd-box" style={{ margin: "12px 0 0" }}><h4>Statement details</h4><p>{bank} · {month(s.period_end)} · {s.pdf_filename || "uploaded PDF"} · processing: <Badge>{s.status || "processing"}</Badge></p>
            {r.averageDailyBalance !== null && <p>Average daily balance {fmt(r.averageDailyBalance)}{r.bankAverage ? ` (bank reports ${fmt(r.bankAverage)})` : ""}</p>}</div>
          {warnings.length > 0 && <div className="dd-box" style={{ margin: "12px 0 0" }}><h4>Warnings</h4><ul className="dd-notes">{warnings.slice(0, 8).map((w, i) => <li key={i}>{w}</li>)}</ul></div>}</div>}
        {stab === "transactions" && <div className="sv-tx">
          <form action={base} className="sv-f"><input type="hidden" name="stmt" value={stmt} /><input type="hidden" name="stab" value="transactions" /><input name="sq" defaultValue={sq} placeholder="Search title or amount" />
            <select name="ty" defaultValue={ty}><option value="">All types</option><option value="credit">Credits</option><option value="debit">Debits</option></select><button hidden type="submit">Search</button></form>
          <div className="sv-n">{txs.length} transaction{txs.length === 1 ? "" : "s"}</div>
          <TxList txs={txs} accounts={d.accounts} statements={d.statements} openHref={(id) => `${base}?stmt=${encodeURIComponent(id)}&stab=overview`} />
          {!txs.length && <div className="dempty">No transactions match</div>}</div>}
        {stab === "statements" && <div className="sv-sl">{d.recon.map(({ statement: x, result: y }) => { const ac = d.accounts.find((z) => z.account_id === x.account_id); return <Link key={x.statement_id} href={`${base}?stmt=${encodeURIComponent(x.statement_id)}&stab=overview`} className={`dd-st link${x.statement_id === stmt ? " cur" : ""}`}><span className="ic">▦</span><div><b>{ac?.bank_name || "Unknown"} · {month(x.period_end)}</b><small>•••• {String(ac?.account_last4 ?? "").padStart(4, "0")} · {fmtDate(x.period_start)} – {fmtDate(x.period_end)}</small></div><span>{y.txCount} transactions</span><em className={y.status === "PASS" ? "g" : "w"} /></Link>; })}</div>}
      </aside></div></div>;
}
