import Link from "next/link";
import type { Account, Statement, Transaction } from "@/types";
import { fmt, fmtDate } from "@/lib/money";
import { effectiveCategory, labelOf } from "@/lib/transactions/classify";
import { AssignButton } from "./assign-button";

const month = (iso: string) => (iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "—");

/** Transaction rows that expand in place to show date, direction, account, classification and the source statement. */
export function TxList({ txs, accounts, statements, openHref }: { txs: Transaction[]; accounts: Account[]; statements: Statement[]; openHref: (statementId: string) => string }) {
  const acc = new Map(accounts.map((a) => [a.account_id, a])), st = new Map(statements.map((s) => [s.statement_id, s]));
  return <div className="txl">{txs.map((t) => {
    const a = acc.get(t.account_id), s = st.get(t.statement_id), bank = a?.bank_name || "Unknown", last = String(a?.account_last4 ?? "").padStart(4, "0"), credit = t.amount > 0;
    return <details className="tx" key={t.tx_id}><summary>
      <span className="tx-dot" /><span className="tx-ico">▤</span>
      <div className="tx-m"><b title={t.description}>{t.description}</b><small>{bank} · •••• {last} · {fmtDate(t.date)}</small></div>
      <div className="tx-a"><b className={credit ? "cr" : ""}>{credit ? "+" : "−"}{fmt(Math.abs(t.amount))}</b><small>{labelOf(t)}</small></div><i className="tx-ch">⌃</i></summary>
      <div className="tx-d">
        <div className="tx-g4"><div><small>DATE</small><b>{fmtDate(t.date)}</b></div><div><small>DIRECTION</small><b>{credit ? "Credit" : "Debit"}</b></div><div><small>ACCOUNT</small><b>{bank} · •••• {last}</b></div><div><small>BALANCE AFTER</small><b>{t.running_balance === null || t.running_balance === undefined ? "N/A" : fmt(t.running_balance)}</b></div></div>
        <div className="tx-c"><div><small>CLASSIFICATION</small><b>{labelOf(t)}</b>{t.review_flag ? <em>{t.review_flag.replace(/^REVIEW:\s*/, "")}</em> : null}</div>{!credit && <AssignButton txId={t.tx_id} expected={t.classification} assigned={effectiveCategory(t) === "funding_payment"} />}</div>
        {s && <div className="tx-s"><span className="tx-bank">▦</span><div><small>SOURCE STATEMENT</small><b>{bank} · {month(s.period_end)}</b></div><Link href={openHref(s.statement_id)}>Open statement ↗</Link></div>}
      </div></details>; })}</div>;
}
