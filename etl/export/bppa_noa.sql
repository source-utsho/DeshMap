-- Exported as src.bppa_noa: the name bppa_award_notice stays on the never-export list of the
-- checks (excludedNames), which guards its text column.
-- BPPA website award notices (NOA letters and Schedule 9 reports). Round 2, R1: record kind
-- bppa_noa (BN-<noa_id>). NEVER text (docs/DATA.md §2). Left out also: officer_name,
-- officer_designation, consultant_address, responsive_names_raw, report_fields, list_row, the
-- file and OCR bookkeeping. The winner is shown only when the name reads as a firm.
select noa_id, ministry, agency, ref_no, title, reference_description, consultant_name,
       publication_date, file_url, file_kind, text_class, form_code, tenders_received,
       successful_tenderer, accepted_price_amount, accepted_price_currency, report_noa_date,
       report_package_no, report_pe_name, letter_value_amount, embedded_tender_id, first_seen,
       parsed_at
from public.bppa_award_notice
