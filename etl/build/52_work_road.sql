-- Step 52 (card 1a, 20 Dec 2026): pub_next.work_road, "the title names this LGED road".
--
-- Codes typed in titles are unreliable (docs/LOCATE.md method 1), so this links a work to the LGED
-- roads of its upazila whose name its title writes (method 9, gate `road_named`): a road's ends
-- (etl.road_ends: "Dharla bridge-Awliarhat G.C. Rd." → dharla, awliarhat) that are rare among the
-- upazila's titles (etl.road_end_rare: at most 3% of them; the upazila's own name is in most), and
-- two different ones of them in the title, in one item of a title of several (etl.road_ends_one_item).
-- A link to several roads is a candidate, never a place: nothing is drawn from it, the work keeps its
-- places and its badge. A work with no pin or line whose title names one road only gets that road's
-- line inside its upazila (card K1, 23 Dec 2026: the end of this file). The camera (card 1b) uses the
-- links to list the works whose title names the road a visitor is standing on (the works not drawn). The works already drawn on a road line (P2 in work_place) are
-- listed too, as basis 'mapped', so the reader needs one table.
--
--   record_id  pub.work.anchor_record_id at build time (the stable key, as place_hint keys works;
--              the hourly update may later move a work's anchor to a newer tender, so a reader
--              inside pub joins on work_id, and app tables keep record_id)
--   work_id    pub.work.work_id of this build (a convenience; changes across rebuilds)
--   road_code  pub.road.road_code
--   ends       rare ends of the road the title holds, in one item (etl.road_ends_one_item): 2 or
--              more for 'named'; for 'mapped' counted the same way, whatever the work's type
--              (0 when the title holds none, or the road has no rare end in the work's upazila)
--   n_roads    roads this work is linked to in this table
--   basis      'named' (found by name only) | 'mapped' (the work has a drawn line on this road)
-- Works in scope for 'named': works (nature), not cancelled, not a purchase, of type road,
-- bridge_culvert or repair_maintenance, with an upazila.
--
-- The roads of the 2014 file's uncoded units (card RD1: pub_next.road.code_basis 'none' or 'derived',
-- whole upazilas such as Mymensingh's) were never part of what the road_named gate measured. They
-- are read like every road (an end's rarity counts titles, not roads, so the other roads' links do
-- not change), but their links go into work_road, count in n_roads and can be drawn only while the
-- gate road_named_uncoded is on as well, and only for a work with no link to a road of the file
-- (nor a drawn line on any road): a work the file's roads already link keeps exactly what it has, so
-- opening the gate never takes a line away (in the dry run of 25 Dec 2026, 38 works would have lost
-- theirs to a second link, most of them rightly drawn: one road crossing a unit border, the same
-- road twice). Nor for a title that lists several roads or cites an RHD road
-- (etl.road_title_lists_roads, etl.road_title_rhd). While the gate is off, bld.wr_uncoded keeps the
-- one-road links it would add and what would become of them (the gate's hand read is drawn there).

drop table if exists pub_next.work_road;
create table pub_next.work_road (
  record_id text not null,
  work_id   bigint not null,
  road_code text not null,
  ends      smallint not null,
  n_roads   smallint not null,
  basis     text not null check (basis in ('named', 'mapped')),
  primary key (record_id, road_code)
);

create schema if not exists bld;
drop table if exists bld.wr_title, bld.wr_end, bld.wr_hit, bld.wr_rare, bld.wr_cand, bld.wr_link, bld.wr_draw, bld.wr_uncoded;
select coalesce((select enabled from app.loc_gate where method = 'road_named_uncoded'), false) as road_named_uncoded_on \gset

-- Every work of an upazila: an end's frequency is counted over all its titles, not only the ones in
-- scope, so a word of every purchase title ("upazila", the district) is not taken for a road's end.
create table bld.wr_title as
select w.work_id, w.anchor_record_id as record_id, w.upazila_id,
       etl.road_title_key(concat_ws(' ', w.title_en, w.title_bn)) as tx,
       (w.nature = 'works' and w.stage is distinct from 'cancelled' and w.site_kind is distinct from 'purchase'
        and w.work_type in ('road', 'bridge_culvert', 'repair_maintenance')) as in_scope
  from pub_next.work w
 where w.upazila_id is not null;
analyze bld.wr_title;

-- The ends of every named road in each upazila it runs through; a road with one end cannot be told
-- from another road that shares that end, so only roads with two or more.
create table bld.wr_end as
select r.road_code, u.upazila_id, e.k
  from (select road_code, upazila_id, upazila_ids, etl.road_ends(name) as ends from pub_next.road) r
  cross join lateral unnest(coalesce(r.upazila_ids, array[r.upazila_id])) u(upazila_id)
  cross join lateral unnest(r.ends) e(k)
 where cardinality(r.ends) >= 2 and u.upazila_id is not null;
analyze bld.wr_end;

-- Which titles of the upazila hold each end (as a substring of the title run together).
create table bld.wr_hit as
select k.upazila_id, k.k, t.work_id, t.in_scope
  from (select distinct upazila_id, k from bld.wr_end) k
  join bld.wr_title t on t.upazila_id = k.upazila_id and strpos(t.tx, k.k) > 0;
analyze bld.wr_hit;

-- The rare ends of each road in each upazila it runs through (one or more).
create table bld.wr_rare as
with n as (
  select upazila_id, count(*)::int as n_titles from bld.wr_title group by 1
), rare as (
  select h.upazila_id, h.k
    from bld.wr_hit h join n using (upazila_id)
   group by h.upazila_id, h.k, n.n_titles
  having etl.road_end_rare(count(*)::int, n.n_titles)
)
select e.road_code, e.upazila_id, array_agg(e.k order by e.k) as ends
  from bld.wr_end e join rare using (upazila_id, k)
 group by 1, 2;
alter table bld.wr_rare add primary key (road_code, upazila_id);
analyze bld.wr_rare;

-- Pairs whose title holds two different rare ends of the road (read whole), then the ends counted
-- again in one item of a title of several, and with an end inside another found end counted once.
create table bld.wr_cand as
with rare_end as materialized (
  select r.road_code, r.upazila_id, k from bld.wr_rare r cross join lateral unnest(r.ends) k
   where cardinality(r.ends) >= 2
), pair as (
  select h.work_id, e.road_code, h.upazila_id
    from bld.wr_hit h
    join rare_end e using (upazila_id, k)
   where h.in_scope
   group by 1, 2, 3
  having count(distinct h.k) >= 2
)
select p.work_id, p.road_code,
       etl.road_ends_in(etl.road_title_key(concat_ws(' ', w.title_en, w.title_bn)), rr.ends) as ends_whole,
       etl.road_ends_one_item(concat_ws(' . ', w.title_en, w.title_bn), rr.ends) as ends
  from pair p
  join bld.wr_rare rr using (road_code, upazila_id)
  join pub_next.work w using (work_id);

\echo step 52: candidate pairs (two rare ends in the whole title), kept after an end inside another is counted once, kept after the one-item test
select count(*) as pairs, count(*) filter (where ends_whole >= 2) as distinct_ends, count(*) filter (where ends >= 2) as one_item
  from bld.wr_cand;

-- Every link: n_all counts the work's links to any road, n_file those of the file's own roads and
-- any road the work is drawn on (kept_when_off: kept whatever road_named_uncoded says). An uncoded
-- road's link is usable only for a work with n_file = 0 whose title is not refused (`refused`).
create table bld.wr_link as
with named as (
  select work_id, road_code, ends from bld.wr_cand where ends >= 2
), mapped as (
  select distinct wp.work_id, wp.road_code
    from pub_next.work_place wp join pub_next.road r using (road_code)
   where wp.precision = 2 and wp.geom is not null
), j as (
  select coalesce(m.work_id, n.work_id) as work_id, coalesce(m.road_code, n.road_code) as road_code,
         n.ends, case when m.work_id is not null then 'mapped' else 'named' end as basis
    from named n full join mapped m using (work_id, road_code)
), l as (
  select j.work_id, j.road_code, j.ends, j.basis, r.code_basis <> 'file' as uncoded,
         (j.basis = 'mapped' or r.code_basis = 'file') as kept_when_off
    from j join pub_next.road r using (road_code)
), t as (
  select w.work_id,
         case when etl.road_title_rhd(concat_ws(' . ', w.title_en, w.title_bn)) then 'uncoded_title_rhd_road'
              when etl.road_title_lists_roads(concat_ws(' . ', w.title_en, w.title_bn)) then 'uncoded_title_lists_roads' end as refused
    from pub_next.work w
   where w.work_id in (select work_id from l where uncoded and not kept_when_off)
), c as (
  select l.*, case when l.uncoded and not l.kept_when_off then t.refused end as refused,
         count(*) over (partition by l.work_id) as n_all,
         count(*) filter (where l.kept_when_off) over (partition by l.work_id) as n_file
    from l left join t using (work_id)
)
select c.*, (c.uncoded and not c.kept_when_off and c.n_file = 0 and c.refused is null) as uncoded_usable
  from c;
analyze bld.wr_link;

-- A mapped link the name rule did not find (out of scope, or under two ends) is counted here, so
-- `ends` says the same thing on every row.
insert into pub_next.work_road (record_id, work_id, road_code, ends, n_roads, basis)
select w.anchor_record_id, j.work_id, j.road_code,
       coalesce(j.ends, etl.road_ends_one_item(concat_ws(' . ', w.title_en, w.title_bn), rr.ends), 0),
       -- (a work with a link of the file counts only those, as before card RD1; one without counts
       -- its uncoded links, all usable or none: a refusal is the title's)
       case when j.kept_when_off then j.n_file else j.n_all end, j.basis
  from bld.wr_link j join pub_next.work w using (work_id)
  left join bld.wr_rare rr on j.ends is null and rr.road_code = j.road_code and rr.upazila_id = w.upazila_id
 where j.kept_when_off or (:'road_named_uncoded_on'::bool and j.uncoded_usable);

create index work_road_road_code on pub_next.work_road (road_code);
create index work_road_work_id on pub_next.work_road (work_id);
analyze pub_next.work_road;

\echo step 52: road links by basis (named: works that name roads and are not drawn on them)
select basis, count(*) as links, count(distinct record_id) as works, count(distinct road_code) as roads,
       count(distinct record_id) filter (where n_roads = 1) as works_one_road
  from pub_next.work_road group by 1 order by 1;
\echo step 52: named links by work type; works with no pin or line at all
select w.work_type, count(*) as links, count(distinct wr.record_id) as works,
       count(distinct wr.record_id) filter (where not exists (select 1 from pub_next.work_place wp
                                                              where wp.work_id = wr.work_id and wp.precision <= 2 and wp.geom is not null)) as not_drawn
  from pub_next.work_road wr join pub_next.work w using (work_id)
 where wr.basis = 'named' group by 1 order by 2 desc;

-- Method 9 draws (card K1, 23 Dec 2026; docs/LOCATE.md method 9 "road_named"): a work with no pin or
-- line whose title names one road only, a road LGED's map draws, gets that road as a P2 line, clipped
-- to the work's upazila. Only finer, only inside: the line is the road's pieces that lie in the
-- upazila the work already has (the rule P2 roads of a scattered code follow, 30_place.sql), and
-- within about 2 km of a union the work has; a road with none there is not drawn. A network road
-- (etl's wl_road_flag rule: ten parts or more, or 20 km and ten times the title's stated length) is
-- not drawn either: its name is a corridor, not the work's site. The row's record is the work's
-- anchor, or its first record that is not an award or a project (an award names the work, not its
-- site; reconcile "R1 place rows drawn"). Not written to record_place: the link is the work's title
-- read against its upazila's roads, not one record's own place.
--   status   has_pin_or_line | r1_only | road_network | outside_upazila | road_far_from_union |
--            gate_off | drawn
select coalesce((select enabled from app.loc_gate where method = 'road_named'), false) as road_named_on \gset

drop table if exists bld.wr_draw;
create table bld.wr_draw as
with c as (
  select wr.work_id, wr.road_code, wr.ends, w.upazila_id, w.anchor_record_id,
         concat_ws(' ', w.title_en, w.title_bn) as title, r.code_basis <> 'file' as uncoded, null::text as refused
    from pub_next.work_road wr
    join pub_next.work w using (work_id)
    join pub_next.road r using (road_code)
   where wr.basis = 'named' and wr.n_roads = 1 and w.upazila_id is not null
  union all
  -- the one-road links of the uncoded roads that are not in work_road: all of them while
  -- road_named_uncoded is off (measured, never drawn), the refused ones whatever it says
  select l.work_id, l.road_code, l.ends, w.upazila_id, w.anchor_record_id,
         concat_ws(' ', w.title_en, w.title_bn), true, l.refused
    from bld.wr_link l
    join pub_next.work w using (work_id)
   where l.uncoded and l.basis = 'named' and l.n_all = 1 and w.upazila_id is not null
     and (not :'road_named_uncoded_on'::bool or l.refused is not null)
), rec as (
  -- the anchor when it is not R1, else the work's first record that is not
  select distinct on (c.work_id) c.work_id, r.record_id, r.title_en
    from c join pub_next.record r on r.work_id = c.work_id
   where not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
   order by c.work_id, r.record_id <> c.anchor_record_id, r.record_id
), piece as (
  select c.work_id, st_multi(st_collect(d.geom))::geometry(MultiLineString, 4326) as geom
    from c
    join pub_next.road r using (road_code)
    join pub_next.place up on up.place_id = c.upazila_id
    cross join lateral st_dump(r.geom) d
   where st_intersects(d.geom, up.geom)
   group by c.work_id
)
select c.work_id, c.road_code, c.upazila_id, rec.record_id, p.geom, o.stage, o.sort_date, o.office_district_id, c.uncoded,
       jsonb_build_object('method', 'road_named', 'road_name', r.name, 'road_type', r.road_type,
                          'length_m', round(r.length_m), 'n_ends', c.ends,
                          'ends', to_jsonb(etl.road_end_names(r.name, etl.road_title_key(c.title), rr.ends))) as how,
       case when exists (select 1 from pub_next.work_place wp where wp.work_id = c.work_id and wp.precision <= 2) then 'has_pin_or_line'
            when c.refused is not null then c.refused
            when rec.record_id is null then 'r1_only'
            when r.n_parts >= 10 or (r.length_m > 20000 and (etl.stated_length_m(rec.title_en) is null
                                                             or r.length_m > 10 * etl.stated_length_m(rec.title_en))) then 'road_network'
            when p.geom is null then 'outside_upazila'
            when exists (select 1 from pub_next.work_place u where u.work_id = c.work_id and u.precision = 3)
                 and not exists (select 1 from pub_next.work_place u join pub_next.place un on un.place_id = u.place_id
                                  where u.work_id = c.work_id and u.precision = 3 and un.geom is not null
                                    and st_dwithin(p.geom, un.geom, 0.02)) then 'road_far_from_union'
            when not :'road_named_on'::bool then 'gate_off'
            when c.uncoded and not :'road_named_uncoded_on'::bool then 'uncoded_gate_off'
            else 'drawn' end as status
  from c
  join pub_next.road r using (road_code)
  left join bld.wr_rare rr on rr.road_code = c.road_code and rr.upazila_id = c.upazila_id
  left join rec using (work_id)
  left join piece p using (work_id)
  -- the stage and feed date every row of a work carries (50_work.sql), and the office's district,
  -- read before the rows the line replaces go
  left join lateral (select o.stage, o.sort_date, o.office_district_id from pub_next.work_place o
                      where o.work_id = c.work_id order by o.seq limit 1) o on true;

\echo step 52: one-road named links, drawn or why not (method 9, gates road_named and, for the uncoded roads, road_named_uncoded)
select uncoded, status, count(*) as works from bld.wr_draw group by 1, 2 order by 1, 3 desc;
\echo step 52: works whose title also names an uncoded road, kept on the roads of the file only (links not used; how many are drawn)
select count(distinct l.work_id) as works, count(distinct d.work_id) filter (where d.status = 'drawn') as drawn
  from bld.wr_link l left join bld.wr_draw d using (work_id)
 where l.uncoded and not l.kept_when_off and l.n_file > 0;

-- Kept after the step (the others go): the uncoded roads' one-road links and their decision, for
-- the gate's hand read (card RD1).
create table bld.wr_uncoded as
select d.work_id, d.road_code, d.upazila_id, d.record_id, d.status, d.how from bld.wr_draw d where d.uncoded;

-- The work's coarser rows that only repeat the line's upazila or district go, as 40_work_place.sql
-- drops a P3-P5 row that repeats a finer row's ancestor; a union row stays (it is finer than the
-- line's place). Then the line row, first by precision, and the rows renumbered.
delete from pub_next.work_place wp
 using bld.wr_draw d join pub_next.place up on up.place_id = d.upazila_id
 where d.status = 'drawn' and wp.work_id = d.work_id and wp.precision >= 4
   and wp.place_id in (up.place_id, up.district_id);

insert into pub_next.work_place (work_id, seq, precision, place_id, district_id, upazila_id, union_id, geom,
                                 road_code, evidence, confidence, source, differs_from_office, office_district_id,
                                 record_id, method, licence, role, how, stage, sort_date)
select d.work_id, -1, 2, d.upazila_id, up.district_id, d.upazila_id, null, d.geom,
       d.road_code, 'road_named', 'medium', 'title_text',
       up.district_id is distinct from d.office_district_id, d.office_district_id,
       d.record_id, 'road_named', 'lged', 'site', d.how, d.stage, d.sort_date
  from bld.wr_draw d
  join pub_next.place up on up.place_id = d.upazila_id
 where d.status = 'drawn';

-- (two passes: the primary key (work_id, seq) is checked row by row)
update pub_next.work_place wp set seq = wp.seq - 10000
  from bld.wr_draw d where d.status = 'drawn' and wp.work_id = d.work_id;
update pub_next.work_place wp set seq = n.seq
  from (select o.work_id, o.seq as old, row_number() over (partition by o.work_id order by o.precision, o.seq)::smallint as seq
          from pub_next.work_place o join bld.wr_draw d on d.work_id = o.work_id and d.status = 'drawn') n
 where wp.work_id = n.work_id and wp.seq = n.old;

-- The headline and place ids stay: the line lies in the work's upazila (and union).
update pub_next.work w set best_precision = 2
  from bld.wr_draw d where d.status = 'drawn' and w.work_id = d.work_id;
analyze pub_next.work_place;

\echo step 52: drawn road-name lines by stage and by work type
select wp.stage, count(*) as works from bld.wr_draw d join pub_next.work_place wp on wp.work_id = d.work_id and wp.method = 'road_named'
 where d.status = 'drawn' group by 1 order by 2 desc;
select w.work_type, count(*) as works from bld.wr_draw d join pub_next.work w using (work_id)
 where d.status = 'drawn' group by 1 order by 2 desc;

drop table bld.wr_title, bld.wr_end, bld.wr_hit, bld.wr_rare, bld.wr_cand, bld.wr_link, bld.wr_draw;
