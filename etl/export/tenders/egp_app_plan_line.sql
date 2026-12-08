-- Hourly: the plan packages of the plans (:app_ids) the changed tenders point to, by the index
-- on egp_app_package.app_id. Read from the BASE table: the view egp_app_plan_line would scan
-- all of egp_app_detail (481 MB, no index on app_id) for its office_id on every call.
-- The view's cleaning rules are repeated here so the rows match the nightly copy; office_id is
-- filled in DeshMap from rows of the same plan already held, and by the next nightly copy.
select p.id, p.app_id, p.pkg_id, p.pkg_type, null::integer as office_id, p.ministry, p.division,
       p.organization, p.pe_office, p.project_name, p.app_code, p.financial_year, p.budget_type,
       p.advance_procurement_app, p.district, p.procurement_nature, p.emergency_type,
       p.advance_procurement_pkg, p.package_no, p.package_description, p.category,
       p.approving_authority, p.pq_requires, p.procurement_method, p.procurement_type,
       p.package_type, p.source_of_fund, p.development_partners,
       case when p.est_cost_taka >= 1000 then p.est_cost_taka end as est_cost_taka,
       p.days_to_signing,
       case when b.lo is null or p.date_advertisement between b.lo and b.hi then p.date_advertisement end as date_advertisement,
       case when b.lo is null or p.date_submission between b.lo and b.hi then p.date_submission end as date_submission,
       case when b.lo is null or p.date_opening between b.lo and b.hi then p.date_opening end as date_opening,
       case when b.lo is null or p.date_evaluation_report between b.lo and b.hi then p.date_evaluation_report end as date_evaluation_report,
       case when b.lo is null or p.date_approval_award between b.lo and b.hi then p.date_approval_award end as date_approval_award,
       case when b.lo is null or p.date_noa between b.lo and b.hi then p.date_noa end as date_noa,
       case when b.lo is null or p.date_signing between b.lo and b.hi then p.date_signing end as date_signing,
       case when b.lo is null or p.date_completion between b.lo and b.hi then p.date_completion end as date_completion,
       p.n_lots, p.is_partial, p.row_key, p.loaded_at
from public.egp_app_package p
cross join lateral (
  select case when p.financial_year ~ '^[0-9]{4}-[0-9]{4}$'
              then (make_date(left(p.financial_year, 4)::int, 7, 1) - interval '2 years')::date end as lo,
         case when p.financial_year ~ '^[0-9]{4}-[0-9]{4}$'
              then (make_date(left(p.financial_year, 4)::int + 1, 6, 30) + interval '10 years')::date end as hi
) b
where p.app_id = any(:'app_ids'::text[])
