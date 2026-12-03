import type { Lender } from "@/types";

/** What the broker types in the "merchant profile" bar. Empty means "don't check this". */
export interface Profile { credit: string; tib: string; revenue: string; nsf: string; positions: string; adb: string; state: string }
export const PROFILE_KEYS = ["credit", "tib", "revenue", "nsf", "positions", "adb", "state"] as const;
const n = (v: string | undefined) => { const t = (v ?? "").replace(/[$,\s]/g, ""); return t !== "" && Number.isFinite(Number(t)) ? Number(t) : null; };
export const hasProfile = (p: Profile) => PROFILE_KEYS.some((k) => p[k].trim() !== "");

export interface FitFunder { credit_score: string; states_any: string; states_none: string }
export interface Fit { ok: boolean; why: string[] }

/** Would a merchant with this profile pass the lender's own limits? Only filled-in profile boxes and listed limits are checked. */
export function fit(p: Profile, alex?: Lender, b2?: FitFunder): Fit {
  const why: string[] = [];
  const need = (label: string, have: number | null, limit: string | undefined, test: ">=" | "<=") => {
    const l = n(limit); if (have === null || l === null) return;
    if (!(test === ">=" ? have >= l : have <= l)) why.push(`${label}: ${have.toLocaleString("en-US")} (${test === ">=" ? "needs " + l.toLocaleString("en-US") + "+" : "max " + l.toLocaleString("en-US")})`);
  };
  if (alex) {
    need("Credit score", n(p.credit), alex.min_credit_score, ">=");
    const tib = n(p.tib), months = n(alex.min_time_in_business_months);
    if (tib !== null && months !== null && tib * 12 < months) why.push(`Time in business: ${tib} yr (needs ${months / 12}+)`);
    need("Monthly revenue", n(p.revenue), alex.min_monthly_revenue, ">=");
    need("NSF", n(p.nsf), alex.max_nsf_per_month, "<=");
    need("Positions", n(p.positions), alex.max_existing_positions, "<=");
    need("Daily balance", n(p.adb), alex.min_avg_daily_balance, ">=");
  }
  if (b2) {
    if (!alex) need("Credit score", n(p.credit), b2.credit_score, ">=");
    const st = p.state.trim().toLowerCase(), list = (v: string) => v.split(/,\s*/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (st && b2.states_any.trim() && !list(b2.states_any).includes(st)) why.push(`State ${p.state} is not served`);
    if (st && list(b2.states_none).includes(st)) why.push(`State ${p.state} is excluded`);
  }
  return { ok: why.length === 0, why };
}
