import { ENTITY_TYPES, ROLES } from "@/lib/submit-options";
import type { Merchant } from "@/types";

/**
 * The GoHighLevel contact layout. One contact per merchant: the owner (who is also the applicant) is the person.
 * Standard GHL fields carry the owner's name, birthday, personal email and phone, and the home address.
 * Everything else is a custom field, kept in the folders below in this order.
 */
export const FOLDERS = ["1. OWNER INFORMATION", "2. MERCHANT INFORMATION", "3. LENDER REQUIREMENTS", "4. PERSONAL TAX & CREDIT"] as const;
export type GhlType = "TEXT" | "NUMERICAL" | "DATE" | "PHONE" | "SINGLE_OPTIONS";
export interface GhlField { key: string; name: string; type: GhlType; folder: number; options?: readonly string[] }

export const FIELDS: GhlField[] = [
  { key: "owner_role", name: "Owner Role", type: "SINGLE_OPTIONS", folder: 0, options: ROLES },
  { key: "ownership_pct", name: "Ownership Percentage", type: "NUMERICAL", folder: 0 },

  { key: "trade_name", name: "Trade Name (DBA)", type: "TEXT", folder: 1 },
  { key: "legal_name", name: "Legal Name", type: "TEXT", folder: 1 },
  { key: "entity_type", name: "Type of Entity", type: "SINGLE_OPTIONS", folder: 1, options: ENTITY_TYPES },
  { key: "incorporation_date", name: "Incorporation Date", type: "DATE", folder: 1 },
  { key: "industry", name: "Industry", type: "TEXT", folder: 1 },
  { key: "business_tax_id", name: "Business Tax ID (Last 4)", type: "TEXT", folder: 1 },
  { key: "business_phone", name: "Business Phone", type: "PHONE", folder: 1 },
  { key: "business_email", name: "Business Email", type: "TEXT", folder: 1 },
  { key: "website", name: "Business Website", type: "TEXT", folder: 1 },
  { key: "street_address", name: "Street Address", type: "TEXT", folder: 1 },
  { key: "city", name: "Business City", type: "TEXT", folder: 1 },
  { key: "state", name: "State/Region", type: "TEXT", folder: 1 },
  { key: "zip", name: "ZIP Code", type: "TEXT", folder: 1 },
  { key: "country", name: "Business Country", type: "TEXT", folder: 1 },
  { key: "home_based", name: "Home Based", type: "SINGLE_OPTIONS", folder: 1, options: ["Yes", "No"] },

  // what the lender asks for, not the merchant's real numbers
  { key: "req_revenue", name: "Lender Monthly Gross Revenue Required", type: "NUMERICAL", folder: 2 },
  { key: "req_tib", name: "Lender Time in Business Required (Years)", type: "NUMERICAL", folder: 2 },
  { key: "req_credit", name: "Lender Credit Score Minimum Required", type: "NUMERICAL", folder: 2 },
  { key: "req_nsf", name: "Lender NSF Maximum Required", type: "NUMERICAL", folder: 2 },
  { key: "req_pos_min", name: "Lender Positions Minimum Required", type: "NUMERICAL", folder: 2 },
  { key: "req_pos_max", name: "Lender Positions Maximum Required", type: "NUMERICAL", folder: 2 },
  { key: "req_balance", name: "Lender Daily Balance Required", type: "NUMERICAL", folder: 2 },

  { key: "personal_credit", name: "Personal Credit Score", type: "NUMERICAL", folder: 3 },
  { key: "personal_tax_id", name: "Personal Tax ID (Last 4)", type: "TEXT", folder: 3 },
];

type Row = Record<string, string | undefined>;
const num = (v: string | undefined) => { const t = (v ?? "").replace(/[$,\s]/g, ""); return t !== "" && Number.isFinite(Number(t)) ? t : ""; };
const iso = (v: string | undefined) => { const m = (v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : ""; };
const COUNTRY: Record<string, string> = { "united states": "US", usa: "US", us: "US", canada: "CA" };
export const countryCode = (v: string) => COUNTRY[v.trim().toLowerCase()] ?? v.trim();

/** Everything we know about one merchant and its owner, ready for GoHighLevel. `standard` are GHL's own contact fields; `custom` is keyed by FIELDS key. */
export function contactFor(m: Merchant, owner: Row | undefined) {
  const x = m as unknown as Row, o = owner ?? {};
  const tibYears = m.time_in_business_months ? String(Math.round((Number(m.time_in_business_months) / 12) * 10) / 10) : "";
  const standard = {
    firstName: (o.first_name ?? "").trim(), lastName: (o.last_name ?? "").trim(), email: (o.email ?? "").trim(), phone: (o.phone ?? "").trim(), dateOfBirth: iso(o.date_of_birth),
    address1: (o.street_address ?? "").trim(), city: (o.city ?? "").trim(), state: (o.state ?? "").trim(), postalCode: (o.zip ?? "").trim(), country: countryCode(o.country ?? ""),
    companyName: m.legal_name.trim(), website: (x.website ?? "").trim(),
  };
  const custom: Record<string, string> = {
    owner_role: o.role ?? "", ownership_pct: num(o.ownership_pct),
    trade_name: x.trade_name ?? "", legal_name: m.legal_name, entity_type: x.entity_type ?? "", incorporation_date: iso(x.incorporation_date), industry: m.industry ?? "", business_tax_id: x.tax_id_last4 ?? "",
    business_phone: m.phone ?? "", business_email: m.email ?? "", website: x.website ?? "", street_address: m.address ?? "", city: x.city ?? "", state: m.state ?? "", zip: x.zip ?? "", country: x.country ?? "", home_based: x.home_based ?? "",
    req_revenue: num(x.monthly_revenue), req_tib: tibYears, req_credit: num(m.credit_score), req_nsf: num(x.nsf_max), req_pos_min: num(x.positions_min), req_pos_max: num(x.positions_max), req_balance: num(x.daily_balance),
    personal_credit: num(o.credit_score), personal_tax_id: o.tax_id_last4 ?? "",
  };
  return { standard, custom };
}
