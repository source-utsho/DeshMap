-- Step 52 (card 1a, 20 Dec 2026): pub_next.work_road, "the title names this LGED road".
--
-- Codes typed in titles are unreliable (docs/LOCATE.md method 1), so this links a work to the LGED
-- roads of its upazila whose name its title writes (method 9, gate `road_named`): a road's ends
-- (etl.road_ends: "Dharla bridge-Awliarhat G.C. Rd." → dharla, awliarhat) that are rare among the
-- upazila's titles (etl.road_end_rare: at most 3% of them; the upazila's own name is in most), and
-- two different ones of them in the title, in one item of a title of several (etl.road_ends_one_item).
-- A link is a candidate, never a place: nothing is drawn from it (only P1/P2 are drawn), the work
-- keeps its places and its badge. The camera (card 1b) uses it to list the works whose title names
-- the road a visitor is standing on. The works already drawn on a road line (P2 in work_place) are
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
drop table if exists bld.wr_title, bld.wr_end, bld.wr_hit, bld.wr_rare, bld.wr_cand;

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
)
-- A mapped link the name rule did not find (out of scope, or under two ends) is counted here, so
-- `ends` says the same thing on every row.
insert into pub_next.work_road (record_id, work_id, road_code, ends, n_roads, basis)
select w.anchor_record_id, j.work_id, j.road_code,
       coalesce(j.ends, etl.road_ends_one_item(concat_ws(' . ', w.title_en, w.title_bn), rr.ends), 0),
       count(*) over (partition by j.work_id), j.basis
  from j join pub_next.work w using (work_id)
  left join bld.wr_rare rr on j.ends is null and rr.road_code = j.road_code and rr.upazila_id = w.upazila_id;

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

drop table bld.wr_title, bld.wr_end, bld.wr_hit, bld.wr_rare, bld.wr_cand;
