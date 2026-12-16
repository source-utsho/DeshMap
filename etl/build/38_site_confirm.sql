-- Step 38: citizen confirmation (docs/LOCATE.md method 8), after every method that adds a site
-- (steps 30-37) and before step 40 picks each work's places. It reads app (the gate and the
-- approved answers) and never writes it; with the gate closed it only tallies (bld.site_confirm).
-- The function is defined in hooks/site_confirm.sql, loaded by build.sh with the rules.

\echo step 38 citizen confirmation
select * from etl.apply_site_confirm();
