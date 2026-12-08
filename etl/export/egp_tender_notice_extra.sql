-- Further fields of the tender notice page, one row per tender_id (officials and office
-- contacts are published on the notice and allowed by DATA.md section 2).
-- Dropped: documents (only the labels of an empty table on 2,700 pages, no document list),
-- source_file, raw_sha256, raw_bytes (bookkeeping).
select tender_id, division, procurement_type, invitation_for, tender_status, budget_type,
       development_partner, doc_last_selling, pre_meeting_start, pre_meeting_end,
       security_last_date, security_office, security_valid_upto, tender_valid_upto,
       document_available, document_fees, official_name, official_designation,
       official_address, official_phone, official_fax, official_email, extracted_at
from public.egp_tender_notice_extra
