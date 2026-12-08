-- Hourly: notice extras of the tenders just exported (:ids, primary-key lookups) plus rows
-- read since the high-water mark (:since; no index on extracted_at, 97 MB heap, 0.3 s scan).
select tender_id, division, procurement_type, invitation_for, tender_status, budget_type,
       development_partner, doc_last_selling, pre_meeting_start, pre_meeting_end,
       security_last_date, security_office, security_valid_upto, tender_valid_upto,
       document_available, document_fees, official_name, official_designation,
       official_address, official_phone, official_fax, official_email, extracted_at
from public.egp_tender_notice_extra
where tender_id = any(:'ids'::bigint[])
   or extracted_at > :'since'::timestamptz
