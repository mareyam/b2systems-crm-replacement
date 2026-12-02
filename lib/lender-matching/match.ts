import type { Lender, LenderMatch, Merchant } from "@/types";
import type { Underwriting } from "@/lib/underwriting/metrics";
import { extractEmails, extractUrls } from "@/lib/outreach/template";

const blank = (v: string) => !v || /^(n\/?a|none|-|—)$/i.test(v.trim());
export const parseNumber = (v: string): number | null => {
  const m = v.trim().replace(/[$,\s]/g, "").match(/^(\d+(\.\d+)?)([km])?$/i);
  return m ? Number(m[1]) * (m[3]?.toLowerCase() === "k" ? 1e3 : m[3] ? 1e6 : 1) : null;
};
const list = (v: string) => v.split(/[,;|\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);

/** Evaluates only the criteria present in the Lenders tab. Nothing is assumed. */
export function matchLender(l: Lender, merchant: Merchant, u: Underwriting, positionCount: number, unverifiedCount: number, reconciled: boolean): LenderMatch {
  const met: string[] = [], notMet: string[] = [], missing: string[] = [], review: string[] = [];
  let specified = 0;
  const numeric = (raw: string, label: string, actual: number | null, op: "min" | "max") => {
    if (blank(raw)) return;
    specified++;
    const need = parseNumber(raw);
    if (need === null) return void review.push(`${label}: criterion "${raw}" could not be read automatically`);
    if (actual === null) return void missing.push(`${label} (requires ${op} ${raw})`);
    ((op === "min" ? actual >= need : actual <= need) ? met : notMet).push(`${label}: ${actual} (requires ${op} ${raw})`);
  };
  const months = u.months.length;
  const num = (v: string) => (v ? parseNumber(v) : null);
  numeric(l.min_monthly_revenue, "Monthly revenue", u.get("true_monthly_revenue"), "min");
  numeric(l.min_time_in_business_months, "Time in business (months)", num(merchant.time_in_business_months), "min");
  numeric(l.min_credit_score, "Credit score", num(merchant.credit_score), "min");
  numeric(l.min_avg_daily_balance, "Average daily balance", u.get("average_daily_balance"), "min");
  const nsfIds = u.metrics.find((x) => x.name === "nsf_count")!.source_tx_ids;
  const worstNsf = months ? Math.max(0, ...u.months.map((m) => nsfIds.filter((id) => u.monthOf.get(id) === m).length)) : null;
  numeric(l.max_nsf_per_month, "NSF in worst month", worstNsf, "max");
  numeric(l.max_negative_days, `Negative days (${months} month(s) reviewed)`, u.get("negative_balance_days"), "max");
  numeric(l.max_existing_positions, "Existing positions", months ? positionCount : null, "max");
  if (!blank(l.max_existing_positions) && unverifiedCount) review.push(`${unverifiedCount} detected position(s) are unverified`);
  if (!blank(l.restricted_industries)) {
    specified++;
    const ind = merchant.industry.trim().toLowerCase();
    if (!ind) missing.push("Industry");
    else {
      const hit = list(l.restricted_industries).find((r) => ind.includes(r) || r.includes(ind));
      if (hit) notMet.push(`Industry "${merchant.industry}" is restricted ("${hit}")`);
      else met.push(`Industry "${merchant.industry}" is not in the restricted list`);
      const words = ind.split(/\W+/).filter((w) => w.length > 3);
      if (!hit && list(l.restricted_industries).some((r) => words.some((w) => r.includes(w.replace(/s$/, ""))))) review.push("Industry wording partly overlaps the restricted list; confirm");
    }
  }
  if (!blank(l.allowed_states)) {
    specified++;
    const st = merchant.state.trim().toLowerCase(), states = list(l.allowed_states);
    if (!st) missing.push("Merchant state");
    else if (states.includes(st) || states.includes("all")) met.push(`State ${merchant.state} is allowed`);
    else if (states.every((s) => s.length === 2) && st.length === 2) notMet.push(`State ${merchant.state} is not in allowed states`);
    else review.push(`Allowed states "${l.allowed_states}" needs manual reading`);
  }
  if (!specified) review.push("No criteria are recorded for this lender");
  if (!months) missing.push("Bank statement data");
  if (months && !reconciled) review.push("One or more statements are not reconciled");
  const status = notMet.length ? "Ineligible" : missing.length || review.length ? "Potentially eligible / needs review" : "Eligible";
  return {
    lender_id: l.lender_id, lender_name: l.lender_name, status, met, notMet, emails: extractEmails(l.submission_info ?? ""), portal: extractUrls(l.submission_info ?? "")[0] ?? "", missing: [...missing, ...review],
    matchReasons: status === "Eligible" ? [`Meets all ${specified} recorded criteria (not an approval)`] : met.length && status !== "Ineligible" ? [`Meets ${met.length} of ${specified} recorded criteria`] : [],
    rejectionReasons: notMet, source_note: l.source_note, min_funding: l.min_funding, max_funding: l.max_funding,
  };
}
