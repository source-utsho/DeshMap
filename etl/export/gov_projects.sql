-- Government project list of the retired citizen app (ADP projects plus a few e-GP / LGSP and
-- seed rows). OPEN COLUMNS ONLY.
-- Never exported (DATA.md s.2): responsible_official, mp_name, constituency_number
-- (election-related), the citizen-report columns (citizen_yes, citizen_no,
-- total_verifications, citizen_completion_percent, bayesian_confidence, total_reports,
-- reports_done, reports_not_done, unique_gps_locations, photos_submitted, report_days_span,
-- total_signal_strength_done, total_signal_strength_not_done, current_cascade_level), the RTI
-- and ACC columns (rti_reference, rti_filed_at, acc_reference, acc_filed_at).
-- Also left out, being the old app's own judgements and not published facts: status
-- ('flagged' etc. came from citizen reports), audit_flags, audit_severity, audit_updated_at,
-- project_intelligence.
-- Also left out: latitude, longitude. On ADP rows they are 52 distinct points for 526 rows
-- (district / upazila centres set by the old app), so they would put pins on centroids.
-- Rows left out: the 40 with no data_source, all created on 28 Mar 2026: the old app's seed
-- rows (round allocations, "Local contractor", invented coordinates), not published records.
select id, title, title_bn, description, description_bn, source, data_source, adp_project_id,
       fd_code, ministry_name, agency_name, sector_name, sub_sector_name, project_type_name,
       priority_name, approval_status_name, funding_status, responsible_authority,
       responsible_authority_bn, contractor, district, upazila, union_name,
       union_name_normalized, location_text, allocated_amount,
       total_project_cost, past_allocation, gob_amount, foreign_aid_amount, is_foreign_aid,
       capital_allocation, revenue_allocation, cumul_exp_total, cumul_exp_capital,
       cumul_exp_revenue, utilization_rate, financial_breakdown, project_start_date, deadline,
       duration_years, created_at, updated_at
from public.gov_projects
where data_source is not null
