import { fmt, fmtDate, r2 } from "@/lib/money";
import { Panel, Table } from "./ui";
import type { StatementView } from "./transaction-explorer";

const P = ({ r }: { r: boolean | string }) => { const v = r === true ? "pass" : r === false ? "fail" : r; return <b className={v === "pass" ? "good" : v === "fail" ? "bad" : "warn"}>{v === "unavailable" ? "NOT AVAILABLE" : v.toUpperCase()}</b>; };
export function ReconciliationView({ view: { statement: s, result: r, bankAverage, warnings } }: { view: StatementView }) {
  const adbDiff = bankAverage === null || r.averageDailyBalance === null ? null : r2(r.averageDailyBalance - bankAverage);
  return (
    <div>
      <div className={`overall ${r.status === "PASS" ? "ok" : r.status === "FAIL" ? "no" : "mid"}`}>{r.status === "PASS" ? "✓ Reconciled" : r.status === "FAIL" ? "✕ Not reconciled" : "Needs review"} · {r.txCount} transactions</div>
      {r.status === "PASS" && [r.sectionResult, r.daily, r.count].includes("unavailable") && <p className="warn mb-3">Some checks could not run because the statement data for them is not stored.</p>}
      <Panel title="1. Balance roll-forward" desc="Starting balance + credits − debits must equal the statement ending balance.">
        <Table head={["Item", "Amount"]} rows={[["Starting balance", fmt(s.opening_balance)], [`+ Credits (${r.creditCount})`, fmt(r.totalCredits)], [`− Debits (${r.debitCount})`, fmt(r.totalDebits)], ["Calculated ending balance", fmt(r.calculatedClosing)], ["Statement ending balance", fmt(s.closing_balance)], ["Difference", <span key="d">{fmt(r.difference)} <P r={r.balance} /></span>], ["Transaction count vs statement", <span key="c">{r.txCount} / {r.expectedCount ?? "—"} <P r={r.count} /></span>]]} />
      </Panel>
      <Panel title="2. Section counts and totals vs the PDF summary box">
        <Table empty="No summary box stored for this statement." head={["Section", "PDF count", "Extracted", "PDF amount", "Extracted", ""]} rows={r.sections.map((x) => [x.label, x.count ?? "—", x.extractedCount, fmt(x.amount), fmt(x.extractedAmount), <P key="p" r={x.result} />])} />
      </Panel>
      <Panel title="3. Daily balance check" desc={r.days.length ? `${r.daysMatched} days match.` : undefined}>
        <Table empty="No daily balance table or running balances stored for this statement." head={["Date", "Statement", "Calculated", ""]} rows={r.days.map((d) => [fmtDate(d.date), fmt(d.statement), fmt(d.calculated ?? null), <P key="p" r={d.ok} />])} />
        {r.unlisted.length > 0 && <p className="bad m">Posting days missing from the daily table: {r.unlisted.join(", ")}</p>}
      </Panel>
      <Panel title="4. Duplicates and check numbers" desc="Duplicates share date, description, amount and check number. Review them against the PDF.">
        <Table head={["Check", "Result"]} rows={[["Possible duplicates", <span key="d">{r.duplicates.length} <P r={!r.duplicates.length} /> {r.duplicates.map((d) => `${d[0].date} ${d[0].description} ${fmt(d[0].amount)} ×${d.length}`).join("; ")}</span>], ["Rows outside the statement period", r.outOfPeriod.length], ["Check numbers used more than once", r.reusedChecks.map((c) => `${c.number} (${c.amounts.map(fmt).join(", ")})`).join("; ") || "none"], ["Check numbers present", r.checkNumbers.length ? `${r.checkNumbers.length} (${r.checkNumbers[0]}–${r.checkNumbers.at(-1)})` : "none"], ["Gaps in the sequence (informational)", r.checkGaps.join(", ") || "none"]]} />
      </Panel>
      <Panel title="5. Average daily balance" desc="Each calendar day carries the last known balance forward.">
        <Table head={["Item", "Amount"]} rows={[[`Calculated (${r.adbDays} days)`, fmt(r.averageDailyBalance)], ["Bank average ledger balance", fmt(bankAverage)], ["Difference", adbDiff === null ? "—" : <span key="a">{fmt(adbDiff)} <P r={Math.abs(adbDiff) < 0.02} /></span>]]} />
      </Panel>
      {warnings.length > 0 && <Panel title="Extraction errors and warnings"><ul>{warnings.map((w, i) => <li key={i} className="warn">{w}</li>)}</ul></Panel>}
    </div>
  );
}
