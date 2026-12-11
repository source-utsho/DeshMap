-- Method 8, citizen confirmation, on the build side (docs/LOCATE.md "Method 8"). Defines
-- etl.apply_site_confirm(), which the integration calls at the end of 36_locate.sql:
--
--     \ir hooks/site_place_key.sql
--     \ir hooks/site_confirm.sql
--     select etl.apply_site_confirm();
--
-- It reads `app` read-only (app.loc_gate, app.site_vote: approved answers and photo yeses of
-- migration 142) and changes only bld.record_place, before step 40 makes the work's places:
--   * gate citizen_confirm closed: nothing changes (bld.site_confirm is still written, for counts);
--   * confirmed (two people yes, nobody no): the row stays as it is and its `how` gains
--     {"confirm": {"state": "confirmed", "yes": n}} - the basis "confirmed" (src/lib/loc/how.ts
--     basisOf, BASIS_SQL for the tiles) and "confirmed by n visitors" are read from it;
--   * disputed (two people no): the pin or line is not drawn: the row becomes P6 with evidence
--     site_disputed, no geometry and no place, and `how` keeps {"confirm": {"state": "disputed",
--     "no": n}} plus the evidence it had; step 40 drops a P6 row when the work has any other place,
--     so the work falls back to its other places (or "not placed");
--   * review (one no) and open: nothing changes; moderators see review in /admin/sites.
-- Answers count per work (any member record) and per person (the latest; an explicit answer over
-- the same person's photo), exactly as app.site_tally and src/lib/contrib/confirm.ts tallyVotes do.
-- Approved citizen pins (app.citizen_place) are not in bld.record_place: the work page applies the
-- same outcome to them live.

create or replace function etl.apply_site_confirm() returns table (outcome text, rows bigint)
  language plpgsql
as $$
declare
  gate_open boolean := coalesce((select enabled from app.loc_gate where method = 'citizen_confirm'), false);
begin
  drop table if exists bld.site_confirm;
  create table bld.site_confirm as
  with v as (
    select r.work_id, s.place_key, s.person, s.answer, s.via, s.at, s.contribution_id
      from app.site_vote s join pub_next.record r on r.record_id = s.record_id
  ), latest as (
    select distinct on (work_id, place_key, person) work_id, place_key, answer
      from v order by work_id, place_key, person, (via = 'answer') desc, at desc, contribution_id desc
  )
  select work_id, place_key,
         count(*) filter (where answer = 'yes')::int as n_yes,
         count(*) filter (where answer = 'no')::int as n_no,
         count(*) filter (where answer = 'not_sure')::int as n_not_sure,
         app.site_outcome(count(*) filter (where answer = 'yes')::int, count(*) filter (where answer = 'no')::int) as outcome
    from latest group by work_id, place_key;

  if gate_open then
    update bld.record_place rp
       set how = coalesce(rp.how, '{}'::jsonb) || jsonb_build_object('confirm', jsonb_build_object('state', 'confirmed', 'yes', c.n_yes))
      from pub_next.record r, bld.site_confirm c
     where r.record_id = rp.record_id and c.work_id = r.work_id and c.outcome = 'confirmed'
       and c.place_key = etl.site_place_key(rp.precision::int, rp.feature_id, rp.road_code, rp.stretch_m, rp.geom);

    update bld.record_place rp
       set how = coalesce(rp.how, '{}'::jsonb)
                 || jsonb_build_object('confirm', jsonb_build_object('state', 'disputed', 'no', c.n_no, 'was', rp.evidence, 'was_precision', rp.precision, 'was_method', rp.method)),
           precision = 6, geom = null, place_id = null, evidence = 'site_disputed', method = 'citizen_confirm'
      from pub_next.record r, bld.site_confirm c
     where r.record_id = rp.record_id and c.work_id = r.work_id and c.outcome = 'disputed'
       and c.place_key = etl.site_place_key(rp.precision::int, rp.feature_id, rp.road_code, rp.stretch_m, rp.geom);
  end if;

  return query
    select c.outcome || case when gate_open then '' else ' (gate closed)' end, count(*) from bld.site_confirm c group by c.outcome order by 1;
end
$$;
