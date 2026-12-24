-- Step 51 (card PH, 17 Dec 2026): pub_next.place_hint, "the title names this place" on a work's page.
--
-- Tier C items (step 36, kept for current works by step 50) are works whose title names an
-- institution that the open lists may hold, but that method 3 cannot place (docs/LOCATE.md "Method 3
-- as built", "What limits it"). The work page shows the possibility as a hint, never as the work's
-- place: the work keeps its union or upazila and its badge. This table holds only what the page
-- shows, so the page never reads the readers' payload (scores, descriptions, back-test rows):
--   the phrase the title names, how many places share the name, and the best three by name
--   (rank 1-3); for each its name, kind, union and upazila as the payload words them;
--   n_places   the places that remain after the join to gz (not the payload's count)
--   geom       the place's point, only for a source with no coordinate gate (OpenStreetMap: shown
--              with attribution, never in the OCDS file or the API, src/lib/loc/licence.ts) or
--              whose gate is on (LGED survey: gazetteer_lged_coords, owner decision 7); never for
--              another work's typed pin, which the page links to instead
--   other_work that work's anchor record id (deshmap_pin), when it is a work of this build.
-- A separate step, not part of step 50, so it can be run and checked alone against pub_next; it needs
-- step 50's anchors and kept items and nothing after it.

drop table if exists pub_next.place_hint;
create table pub_next.place_hint (
  work_id    text not null,                -- pub.work.anchor_record_id of the work with the hint
  part       smallint not null,            -- 0: the title names one institution; 1..n_parts otherwise
  n_parts    smallint not null,
  phrase     text not null,                -- the institution as the title names it
  n_places   smallint not null,            -- places with a similar name the open lists hold (1-8)
  rank       smallint not null,            -- 1 = best name match (step 36's name score, then id)
  feature_id text not null,                -- '<source>:<id>'; changes across gazetteer reloads
  source     text not null,
  kind       text not null,
  name       text not null,
  name_bn    text,
  union_name text,
  upazila_name text,
  licence    text,
  geom       geometry(Point, 4326),
  other_work text,
  primary key (work_id, part, rank)
);

select to_regclass('pub_next.loc_candidate') is not null and to_regclass('gz.feature') is not null as have_hint_inputs \gset
\if :have_hint_inputs
with item as (
  select c.work_id, c.part, c.n_parts, c.payload
    from pub_next.loc_candidate c
   where c.task = 'site' and c.work_id is not null and c.priority < 9000000   -- current works only
), joined as (
  -- a feature gone since step 36 is no hint; n_places and rank count only the places that remain,
  -- so the words ("one of these 3") always agree with the list
  select i.work_id, i.part, i.n_parts, i.payload #>> '{phrase,text}' as phrase, x.c, x.ord, f.name_bn, f.pt, f.geom, f.ext_ids,
         -- an OpenStreetMap feature copied from the LGED survey (its source tag says so; step 36
         -- counts it as lged_edu too) is held like the survey: fail closed
         case when f.source_id = 'osm' and coalesce(f.ext_ids ->> 'source', '') ~* 'lged' then 'lged_edu' else f.source_id end as coords_of,
         s.licence
    from item i
    cross join lateral jsonb_array_elements(i.payload -> 'candidates') with ordinality as x(c, ord)
    join gz.feature f on f.feature_id = x.c ->> 'feature_id'
    join gz.source s on s.source_id = f.source_id
   where etl.hint_source_ok(f.source_id)   -- DGHS's points only ever count with a second list (K2d)
), cand as (
  select j.*, count(*) over (partition by j.work_id, j.part) as n_places,
         row_number() over (partition by j.work_id, j.part order by (j.c ->> 's_name')::numeric desc, j.ord, j.c ->> 'feature_id') as rank
    from joined j
)
insert into pub_next.place_hint
select c.work_id, c.part, c.n_parts, c.phrase, c.n_places, c.rank, c.c ->> 'feature_id', c.c ->> 'source',
       c.c ->> 'kind', c.c #>> '{names,0}', c.name_bn, c.c ->> 'union', c.c ->> 'upazila', c.licence,
       case when c.c ->> 'source' <> 'deshmap_pin'
             and (g.coords_gate is null or coalesce((select enabled from app.loc_gate a where a.method = g.coords_gate), false))
            then st_setsrid(coalesce(c.pt, st_pointonsurface(c.geom)), 4326) end,
       case when c.c ->> 'source' = 'deshmap_pin' then w.anchor_record_id end
  from cand c
  join gz.source g on g.source_id = c.coords_of
  left join pub_next.record r on c.c ->> 'source' = 'deshmap_pin' and r.record_id = c.ext_ids ->> 'record_id'
  left join pub_next.work w on w.work_id = r.work_id and w.anchor_record_id <> c.work_id
 where c.rank <= 3;
\endif

\echo step 51: place hints by source (works; parts with 1-3 places listed, more: a count only)
select source, count(distinct work_id) as works, count(*) as places,
       count(*) filter (where geom is not null) as with_point, count(*) filter (where geom is null and source <> 'deshmap_pin') as named_only, count(*) filter (where other_work is not null) as linked_work,
       count(*) filter (where n_places > 3) as in_parts_counted_only
  from pub_next.place_hint group by 1 order by 1;
select count(distinct work_id) as works_with_hint from pub_next.place_hint;
