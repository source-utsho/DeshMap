-- Step 37: method 7, the sites two agent readers agreed on (docs/LOCATE.md). Reads app.loc_answer
-- (never writes it) through etl.loc_decisions / etl.loc_site_placements (loc_agent_rules.sql) and
-- adds P1 rows to bld.record_place only while the gate agent_site is on.
--
-- Step 36 (L2, L3) fills pub_next.loc_candidate with the unclear cases of the current works: tier C
-- institution matches (task 'site'; one row per institution, `part` 1..n_parts for a work naming
-- several) and LGED roads whose zero end the rules could not tell (task 'stretch'). The table's
-- shape is fixed here (created empty when step 36 did not make it, so pub always has it) and the
-- payload is src/lib/loc/item.ts `PayloadSchema`. The hashes are set here and again by 36 when it
-- needs decisions itself (stretch directions: etl.loc_agent_directions, gate agent_direction).
-- Step 36 writes every tier C item with a placeholder priority and no work_id (stages are known only
-- in step 50); step 50 keeps those of current works (and any already answered) and sets both. The
-- back-test items live in pub_next.loc_backtest, which this step never reads.
--
-- An agreed site becomes a row only when: the feature is still in gz with site_ok and a point and no
-- flag, and is not from LGED's school survey (nor copied from it into OpenStreetMap); the feature is
-- not only a landmark of a line or area work (etl.loc_landmark_only on the item's title, card K11e:
-- river-bank protection, an embankment with a chainage, or any work whose title has "road", an RHD
-- road number and a chainage, at any kind; power lines and khal work only at a market or
-- growth_centre); the record has
-- no pin or line (best place P3 or coarser); the feature lies inside the record's best place (rule
-- "only finer, only inside"): for a union (P3), in that union or within 2 km of its outline (the
-- search area of method 3 and of the sheet's rule 4); for an upazila (P4), in that
-- upazila; every part of a multi-site work is agreed, each on its own feature; and the pin checks
-- hold (30_place.sql): no feature agreed for records whose best places are two different unions
-- or upazilas (shared_point; a gazetteer feature is a site, so two works at one school are fine
-- when they name the same place). Before the independent check of L4 a union-placed record took a
-- feature anywhere in its upazila, and step 36 was to run the pin checks on rows it never sees.

create table if not exists pub_next.loc_candidate (
  record_id  text not null,
  work_id    text,                          -- pub.work.anchor_record_id
  task       text not null check (task in ('site', 'stretch')),
  part       smallint not null default 0,   -- 0: the work's one item; 1..n_parts: one of several institutions
  n_parts    smallint not null default 1,
  priority   integer not null,              -- lower first: open tenders, then under way by value
  payload    jsonb not null,
  input_hash text,
  primary key (record_id, task, part)
);
select etl.loc_hash_candidates('pub_next.loc_candidate') as hashed;

delete from bld.record_place where method = 'agent_site';
drop table if exists bld.loc_agent_decision;
create table bld.loc_agent_decision as select * from etl.loc_decisions('pub_next.loc_candidate');

do $$
begin
  if not coalesce((select enabled from app.loc_gate where method = 'agent_site'), false) then
    raise notice 'step 37: gate agent_site is off; no rows';
    return;
  end if;
  if to_regclass('gz.feature') is null then
    raise notice 'step 37: gz is not loaded; no rows';
    return;
  end if;
  execute $q$
    with pl as (select * from etl.loc_site_placements('pub_next.loc_candidate')),
    -- the record's best place (it has no pin or line: P3 union or P4 upazila)
    best as (
      select distinct on (r.record_id) r.record_id, r.place_id, r.precision, up.union_id, up.upazila_id
        from bld.record_place r join bld.place_up up on up.place_id = r.place_id
       where r.record_id in (select record_id from pl) and r.precision between 3 and 4
       order by r.record_id, r.precision, r.place_id
    ),
    ok as (
      select p.*, b.place_id as best_place
        from pl p
        join best b using (record_id)
        join gz.feature f on f.feature_id = p.feature_id
        join pub_next.loc_candidate c on c.record_id = p.record_id and c.task = 'site' and c.part = p.part and c.input_hash = p.input_hash
        left join pub_next.place u on u.place_id = b.union_id
       where f.site_ok and f.pt is not null and coalesce(cardinality(f.flags), 0) = 0
         -- never a point of LGED's school survey (200-500 m off; owner 23 Dec 2026: a name aid only),
         -- nor an OpenStreetMap point copied from it, by its source or source_name tag (as
         -- etl.m3_point_list reads them, but any 'lged' in them: fail closed); validate.ts refuses
         -- the pick, this holds for answers loaded before that check
         and f.source_id <> 'lged_edu'
         and not (f.source_id = 'osm'
                  and coalesce(f.ext_ids ->> 'source', '') || ' ' || coalesce(f.ext_ids ->> 'source_name', '') ~* 'lged')
         -- a bazar named in a river-bank protection, embankment or highway title is where the
         -- line passes, not the site; readers picked it as the site (8 of 10 wrong in the full
         -- reading's audit, card K11e). The sheet and the hashes are unchanged, so it is refused here.
         and not etl.loc_landmark_only(f.kind, concat_ws(' ', c.payload -> 'work' ->> 'title_en', c.payload -> 'work' ->> 'title_bn'))
         and not exists (select 1 from bld.record_place r where r.record_id = p.record_id and r.precision <= 2)
         and case when b.union_id is not null
                  then f.union_id = b.union_id or (u.geom is not null and st_dwithin(f.pt::geography, u.geom::geography, 2000))
                  else f.upazila_id = b.upazila_id end
    ),
    -- shared_point: one feature agreed for records whose best places differ
    shared as (select feature_id from ok group by feature_id having count(distinct best_place) > 1)
    insert into bld.record_place (record_id, precision, place_id, geom, evidence, confidence, source,
                                  differs_from_office, office_district_id, method, feature_id, licence, role, how)
    select p.record_id, 1, coalesce(f.union_id, f.upazila_id), f.pt, 'site_agent', 'medium', 'agent_session',
           f.district_id is distinct from od.office_district_id, od.office_district_id,
           'agent_site', f.feature_id, coalesce(s.licence, 'unknown'), 'site',
           jsonb_build_object('method', 'agent_site', 'task', 'site', 'part', p.part, 'parts', p.n_parts, 'readers', p.labels,
                              'prompt_version', etl.loc_prompt_version(),
                              'feature', jsonb_build_object('id', f.feature_id, 'name_en', f.name_en, 'name_bn', f.name_bn,
                                                            'kind', f.kind, 'source', f.source_id, 'source_title', s.title))
      from ok p
      join gz.feature f on f.feature_id = p.feature_id
      left join gz.source s on s.source_id = f.source_id
      left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
     where p.feature_id not in (select feature_id from shared)
       -- a multi-site work is placed whole or not at all: every part must still pass the checks above
       and (select count(*) from ok o where o.record_id = p.record_id and o.feature_id not in (select feature_id from shared)) = p.n_parts
  $q$;
end $$;

analyze bld.record_place;

\echo step 37 agent sessions: decisions on current hashes, and rows added (only while agent_site is on)
select task, status, count(*) as items from bld.loc_agent_decision group by 1, 2 order by 1, 2;
select evidence, count(*) as rows, count(distinct record_id) as records from bld.record_place where method = 'agent_site' group by 1;
