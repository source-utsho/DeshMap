-- Planned packages, one row per APP package, from the cleaned view egp_app_plan_line
-- (impossible planned dates and estimates under Tk 1,000 already NULL, office_id added).
-- The view leaves out the two officials and raw_sha256; the officials are exported separately
-- (egp_app_package_official). All view columns are taken.
select id, app_id, pkg_id, pkg_type, office_id, ministry, division, organization, pe_office,
       project_name, app_code, financial_year, budget_type, advance_procurement_app, district,
       procurement_nature, emergency_type, advance_procurement_pkg, package_no,
       package_description, category, approving_authority, pq_requires, procurement_method,
       procurement_type, package_type, source_of_fund, development_partners, est_cost_taka,
       days_to_signing, date_advertisement, date_submission, date_opening,
       date_evaluation_report, date_approval_award, date_noa, date_signing, date_completion,
       n_lots, is_partial, row_key, loaded_at
from public.egp_app_plan_line
