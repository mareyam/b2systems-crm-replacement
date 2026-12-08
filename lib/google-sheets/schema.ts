/** Column lists. The first block of each tab mirrors the existing spreadsheet exactly;
 *  `extra` columns are appended to the right by the setup script, never inserted or reordered. */
const t = (id: string, base: string, extra = "") => ({ id, base: base.split(" "), extra: extra ? extra.split(" ") : [] });
export const TABS = {
  Merchants: t("merchant_id", "merchant_id legal_name owner address industry state created_at", "email phone time_in_business_months credit_score updated_at trade_name entity_type incorporation_date website city zip country home_based tax_id_last4 monthly_revenue nsf_max positions_min positions_max daily_balance ghl_contact_id"),
  Applicants: t("applicant_id", "applicant_id merchant_id first_name last_name email phone role date_of_birth ownership_pct credit_score tax_id_last4 street_address city state zip country created_at"),
  Deals: t("deal_id", "deal_id merchant_id source_ref status created_at updated_at", "requested_amount use_of_funds ghl_opportunity_id"),
  Accounts: t("account_id", "account_id merchant_id bank_name account_last4 account_holder created_at"),
  Statements: t("statement_id", "statement_id deal_id account_id period_start period_end opening_balance closing_balance pdf_filename drive_file_id drive_link page_count tx_count status processed_at file_sha256", "merchant_id uploaded_at"),
  Transactions: t("tx_id", "tx_id statement_id deal_id account_id date description amount direction pdf_section pdf_page check_number category classification original_classification review_flag extraction_confidence source_text created_at updated_at", "merchant_id running_balance"),
  Statement_Checks: t("statement_id", "statement_id merchant_id sections_json bank_average_balance summary_tx_count warnings_json updated_at"),
  Daily_Balances: t("balance_id", "balance_id merchant_id account_id statement_id date balance created_at"),
  Extraction_Reviews: t("review_id", "review_id merchant_id deal_id statement_id tx_id pdf_page source_text issue extracted_json corrected_json status reviewed_by reviewed_at created_at"),
  Reconciliation: t("recon_id", "recon_id statement_id opening_balance total_credits total_debits calculated_closing statement_closing difference net_change tx_count_extracted tx_count_pdf_summary daily_balance_days_matched status checked_at", "merchant_id"),
  Classification_Log: t("log_id", "log_id tx_id statement_id original_classification updated_classification reason changed_by changed_at source notes", "merchant_id"),
  Funding_Positions: t("position_id", "position_id deal_id funder_name payment_amount frequency est_monthly_repayment first_payment_date last_payment_date payment_count confidence verification_status verified_by verified_at supporting_tx_ids notes created_at", "merchant_id"),
  Underwriting_Metrics: t("metric_id", "metric_id deal_id statement_scope metric_name value method source_tx_ids calculated_at", "merchant_id period_month run_id"),
  Risk_Flags: t("flag_id", "flag_id deal_id category severity explanation supporting_tx_ids supporting_metrics review_status reviewed_by reviewed_at created_at", "merchant_id"),
  Lenders: t("lender_id", "lender_id lender_name min_monthly_revenue min_time_in_business_months min_credit_score min_avg_daily_balance max_nsf_per_month max_negative_days max_existing_positions restricted_industries allowed_states min_funding max_funding source_note"),
  Lender_Matches: t("match_id", "match_id deal_id lender_id status requirements_met requirements_not_met missing_information match_reasons rejection_reasons evaluated_at review_status", "merchant_id"),
  Funders: t("funder_id", "funder_id name active vetted trade_name legal_name entity_type website submission_method submission_email phone languages address tier funding_range term_range country states_any states_none restricted_industries entity_rule entity_types credit_score decision_maker title published_email email_status source_page"),
  Lender_Outreach: t("outreach_id", "outreach_id merchant_id deal_id lender_key lender_name list to_email subject body status ghl_contact_id ghl_conversation_id ghl_message_id sent_by sent_at error"),
  Emails: t("email_id", "email_id thread_id direction status from_name from_email to_name to_email cc bcc subject body_text body_html email_date merchant_id merchant_name lender_key lender_name deal_id deal_name submission_id provider provider_message_id provider_conversation_id in_reply_to error created_by created_at updated_at ai_type ai_summary ai_signed ai_applied"),
  Email_Attachments: t("attachment_id", "attachment_id email_id filename mime_type size_bytes kind statement_id drive_file_id drive_link created_at"),
  Lender_Submissions: t("submission_id", "submission_id merchant_id deal_id lender_key lender_name status created_at updated_at", "ghl_merchant_contact_id ghl_funder_contact_id ghl_opportunity_id ghl_record_id funder_email submission_date email_sent_date response_date match_status requested_amount offered_amount term factor_rate buy_rate commission contract_status funding_status decline_reason contract_document_id contract_url contract_sent_at contract_viewed_at contract_signed_at contract_signed_ref merchant_contract_document_id merchant_contract_status merchant_contract_sent_at merchant_contract_viewed_at merchant_contract_signed_at board_stage board_note"),
  Submission_Events: t("event_id", "event_id submission_id deal_id merchant_id event_date kind note next_action data_json email_id source review_status actor created_at"),
  Deal_Status_History: t("history_id", "history_id deal_id merchant_id old_status new_status changed_by changed_at note"),
  Jobs: t("job_id", "job_id deal_id statement_id job_type status started_at finished_at error_message attempts created_by", "merchant_id pdf_filename file_sha256"),
  Audit_Log: t("audit_id", "audit_id entity_type entity_id action old_value new_value actor timestamp", "merchant_id"),
} as const;
export type TabName = keyof typeof TABS;
export const columns = (tab: TabName): string[] => [...TABS[tab].base, ...TABS[tab].extra];
