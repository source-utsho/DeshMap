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
--
-- An agreed site becomes a row only when: the feature is still in gz with site_ok and a point and no
-- flag; the record has no pin or line (best place P3 or coarser); the feature lies in a union or an
-- upazila the record already names (rule "only finer, only inside"); and every part of a
-- multi-site work is agreed, each on its own feature.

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
    insert into bld.record_place (record_id, precision, place_id, geom, evidence, confidence, source,
                                  differs_from_office, office_district_id, method, feature_id, licence, role, how)
    select p.record_id, 1, coalesce(f.union_id, f.upazila_id), f.pt, 'site_agent', 'medium', 'agent_session',
           f.district_id is distinct from od.office_district_id, od.office_district_id,
           'agent_site', f.feature_id, coalesce(s.licence, 'unknown'), 'site',
           jsonb_build_object('method', 'agent_site', 'task', 'site', 'part', p.part, 'parts', p.n_parts, 'readers', p.labels,
                              'prompt_version', etl.loc_prompt_version(),
                              'feature', jsonb_build_object('id', f.feature_id, 'name_en', f.name_en, 'name_bn', f.name_bn,
                                                            'kind', f.kind, 'source', f.source_id, 'source_title', s.title))
      from etl.loc_site_placements('pub_next.loc_candidate') p
      join gz.feature f on f.feature_id = p.feature_id
      left join gz.source s on s.source_id = f.source_id
      left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
     where f.site_ok and f.pt is not null and coalesce(cardinality(f.flags), 0) = 0
       and not exists (select 1 from bld.record_place r where r.record_id = p.record_id and r.precision <= 2)
       and exists (select 1 from bld.record_place r join bld.place_up up on up.place_id = r.place_id
                    where r.record_id = p.record_id and r.precision between 3 and 4
                      and (r.place_id = f.union_id or up.upazila_id = f.upazila_id))
  $q$;
end $$;

analyze bld.record_place;

\echo step 37 agent sessions: decisions on current hashes, and rows added (only while agent_site is on)
select task, status, count(*) as items from bld.loc_agent_decision group by 1, 2 order by 1, 2;
select evidence, count(*) as rows, count(distinct record_id) as records from bld.record_place where method = 'agent_site' group by 1;
