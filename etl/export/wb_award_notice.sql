-- World Bank contract award notices for Bangladesh. Round 2, R1: record kind wb_award
-- (WN-<notice_id>); linked to the e-GP tender the warehouse's matcher found (tender_match).
-- Left out: notice_text (the whole notice: bidders' names and addresses, people's names),
-- notice_sha256 (bookkeeping).
select notice_id, notice_date, project_id, project_name, bid_reference_no, bid_description,
       procurement_group, procurement_method_code, currency, signed_price, signed_price_bdt,
       n_evaluated, n_rejected, fetched_at
from public.wb_award_notice
