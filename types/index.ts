export type Direction = "credit" | "debit";
export type Row = Record<string, string>;

export interface Merchant {
  merchant_id: string; legal_name: string; owner: string; address: string; industry: string; state: string;
  created_at: string; email: string; phone: string; time_in_business_months: string; credit_score: string; updated_at: string;
  trade_name?: string; entity_type?: string; incorporation_date?: string; website?: string; city?: string; zip?: string; country?: string; home_based?: string; tax_id_last4?: string;
  /** Typed-in lender criteria numbers. When filled they are used instead of the numbers worked out from statements. */
  monthly_revenue?: string; nsf_max?: string; positions_min?: string; positions_max?: string; daily_balance?: string;
  ghl_contact_id?: string;
}
export interface Deal { deal_id: string; merchant_id: string; source_ref: string; status: string; created_at: string; updated_at: string; requested_amount?: string; use_of_funds?: string; ghl_opportunity_id?: string
}
export interface Account { account_id: string; merchant_id: string; bank_name: string; account_last4: string; account_holder: string; created_at: string }
export interface Statement {
  merchant_id?: string;
  statement_id: string; deal_id: string; account_id: string; period_start: string; period_end: string;
  opening_balance: number | null; closing_balance: number | null; uploaded_at?: string; pdf_filename: string; drive_file_id: string; drive_link: string;
  page_count: number | null; tx_count: number | null; status: string; processed_at: string; file_sha256: string;
}
export interface Transaction {
  merchant_id?: string;
  tx_id: string; statement_id: string; deal_id: string; account_id: string; date: string; description: string;
  /** signed: credits positive, debits negative */
  amount: number; direction: Direction; pdf_section: string; pdf_page: number | null; check_number: string;
  category: string; classification: string; original_classification: string; review_flag: string;
  extraction_confidence: string; source_text: string; created_at: string; updated_at: string;
  running_balance: number | null;
}
export interface SectionSummary { label: string; sections: string[]; count: number | null; amount: number | null }
export interface StatementChecks {
  statement_id: string; sections: SectionSummary[]; daily_balances: Record<string, number>;
  bank_average_balance: number | null; summary_tx_count: number | null; extraction_warnings: string[];
}
export interface FundingPosition {
  merchant_id?: string;
  position_id: string; deal_id: string; funder_name: string; payment_amount: number; frequency: string;
  est_monthly_repayment: number; first_payment_date: string; last_payment_date: string; payment_count: number;
  confidence: "high" | "medium" | "low"; verification_status: "unverified" | "suspected" | "confirmed" | "rejected";
  verified_by: string; verified_at: string; supporting_tx_ids: string[]; notes: string; created_at: string;
}
export interface Metric { name: string; label: string; value: number | null; unit: "money" | "count" | "percent" | "ratio"; method: string; source_tx_ids: string[] }
export interface RiskFlag {
  merchant_id?: string;
  flag_id: string; deal_id: string; category: string; severity: "high" | "medium" | "low"; explanation: string;
  supporting_tx_ids: string[]; supporting_metrics: string; review_status: string; reviewed_by: string; reviewed_at: string; created_at: string;
}
export interface Lender {
  lender_id: string; lender_name: string; min_monthly_revenue: string; min_time_in_business_months: string;
  min_credit_score: string; min_avg_daily_balance: string; max_nsf_per_month: string; max_negative_days: string;
  max_existing_positions: string; restricted_industries: string; allowed_states: string; min_funding: string; max_funding: string; source_note: string;
  /** Where applications go (emails and portals) as written on the criteria sheet. Not a column of the Lenders tab. */
  submission_info?: string;
}
export type MatchStatus = "Eligible" | "Potentially eligible / needs review" | "Ineligible";
export interface LenderMatch {
  lender_id: string; lender_name: string; status: MatchStatus; met: string[]; notMet: string[]; missing: string[]; emails: string[]; portal: string;
  matchReasons: string[]; rejectionReasons: string[]; source_note: string; min_funding: string; max_funding: string;
}
export interface ExtractionReview {
  review_id: string; merchant_id: string; deal_id: string; statement_id: string; tx_id: string; pdf_page: string; source_text: string;
  issue: string; extracted_json: string; corrected_json: string; status: string; reviewed_by: string; reviewed_at: string; created_at: string;
}
