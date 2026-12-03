import type { Merchant } from "@/types";
import { US_STATES } from "@/lib/submit-options";
import { extractEmails } from "@/lib/outreach/template";

export interface FunderRow { published_email?: string; website?: string; funder_id: string; name: string; active: string; vetted: string; tier: string; funding_range: string; term_range: string; country: string; states_any: string; states_none: string; restricted_industries: string; entity_rule: string; entity_types: string; credit_score: string }
export type FunderStatus = "Eligible" | "Needs review" | "Ineligible";
export interface FunderMatch { funder_id: string; name: string; status: FunderStatus; active: boolean; vetted: boolean; tier: string; met: string[]; notMet: string[]; missing: string[]; notes: string[]; emails: string[]; portal: string }

const list = (v: string) => v.split(/,\s*/).map((x) => x.trim()).filter(Boolean);
const stateName = (s: string) => { const t = s.trim(); return US_STATES.find(([c, n]) => c.toLowerCase() === t.toLowerCase() || n.toLowerCase() === t.toLowerCase())?.[1] ?? t; };
const has = (text: string, item: string) => text.toLowerCase().includes(item.trim().toLowerCase());

/**
 * Checks a deal's merchant against one funder from the B2 funder directory. Only the criteria that funder lists are checked.
 * Requested amount and term are not recorded in this app, so funding range and term range are noted, not judged.
 */
export function matchFunder(f: FunderRow, m: Merchant, requested: number | null = null): FunderMatch {
  const met: string[] = [], notMet: string[] = [], missing: string[] = [], notes: string[] = [];
  const state = m.state?.trim() ? stateName(m.state) : "", industry = (m.industry ?? "").trim(), entity = (m.entity_type ?? "").trim(), score = Number(String(m.credit_score ?? "").replace(/\D/g, "")) || null;
  const country = (m.country ?? "").trim() || (US_STATES.some(([, n]) => n === state) ? "United States" : "");

  if (f.credit_score.trim()) { const need = Number(f.credit_score); if (!score) missing.push(`Credit score (needs ${need}+)`); else (score >= need ? met : notMet).push(`Credit score ${score} (needs ${need}+)`); }
  if (f.country.trim()) { if (!country) missing.push("Country"); else (list(f.country).some((c) => c.toLowerCase() === country.toLowerCase()) ? met : notMet).push(`Country ${country}`); }
  if (f.states_any.trim()) { if (!state) missing.push("State"); else (list(f.states_any).some((s) => s.toLowerCase() === state.toLowerCase()) ? met : notMet).push(list(f.states_any).some((s) => s.toLowerCase() === state.toLowerCase()) ? `Serves ${state}` : `Does not serve ${state}`); }
  if (f.states_none.trim() && state && list(f.states_none).some((s) => s.toLowerCase() === state.toLowerCase())) notMet.push(`Excludes ${state}`);
  if (f.restricted_industries.trim()) { if (!industry) missing.push("Industry"); else (has(f.restricted_industries, industry) ? notMet : met).push(has(f.restricted_industries, industry) ? `Industry restricted: ${industry}` : `Industry allowed: ${industry}`); }
  if (f.entity_types.trim()) {
    const rule = f.entity_rule.toLowerCase().includes("none") ? "none" : "any";
    if (!entity) missing.push("Type of entity");
    else { const inList = list(f.entity_types).some((e) => e.toLowerCase() === entity.toLowerCase()); const ok = rule === "any" ? inList : !inList; (ok ? met : notMet).push(`Entity ${entity}${ok ? " accepted" : " not accepted"}`); }
  }
  if (f.funding_range.trim()) {
    const nums = [...f.funding_range.matchAll(/\$?\s*([\d,.]+)\s*([km])?/gi)].map((x) => Number(x[1].replace(/,/g, "")) * (x[2]?.toLowerCase() === "k" ? 1e3 : x[2] ? 1e6 : 1)).filter(Number.isFinite);
    if (requested === null) notes.push(`Funding range ${f.funding_range} not checked: no amount is requested on this deal yet.`);
    else if (nums.length >= 2) {
      const inside = requested >= nums[0] && requested <= nums[1];
      (inside ? met : notMet).push(`Requested $${requested.toLocaleString("en-US")} ${inside ? "is inside" : "is outside"} the funding range ${f.funding_range}`);
    } else notes.push(`Funding range ${f.funding_range} could not be read.`);
  }
  if (f.term_range.trim()) notes.push(`Term range ${f.term_range} not checked: no requested term is recorded.`);
  const status: FunderStatus = notMet.length ? "Ineligible" : missing.length ? "Needs review" : "Eligible";
  return { funder_id: f.funder_id, name: f.name, status, active: f.active === "yes", vetted: f.vetted.toLowerCase() === "vetted", tier: f.tier, met, notMet, missing, notes, emails: extractEmails(f.published_email ?? ""), portal: f.website ?? "" };
}

/** Lenders from the criteria workbook whose name says they should not receive deals (inactive, don't send, expired, paused, on hold). */
export const unavailableReason = (name: string) => name.match(/\((?:[^)]*\b)?(inactive|don'?t send|expired[^)]*|pause[^)]*|[^)]*on hold)\)/i)?.[0].replace(/[()]/g, "") ?? "";
