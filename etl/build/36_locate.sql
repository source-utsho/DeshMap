-- Step 36: the location engine's methods that run after sharpening (docs/LOCATE.md). Each method
-- keeps everything it read and decided in a bld table (the yields and the hand-read samples come
-- from there) and adds rows to bld.record_place only while its gate is on (app.loc_gate; the
-- database lets a gate open only on a passing measurement, migration 300).
--
-- Built: method 1, LGED road IDs cited in titles (gate road_cited). Method 0 (typed coordinates)
-- runs inside 30_place.sql, before the pin checks; method 2 (purchases) in 50_work.sql and
-- 60_firm_office.sql. Methods 3-7 (gazetteer, chainage, RHD roads, agent sessions) come next.
--
-- Method 1. A title cites an LGED road code ("Road ID No. 413453012", etl.road_ids). The first five
-- digits are the road's division, district and upazila, so the code is checked against what the
-- record already says (rule "only finer, only inside"):
--   * the upazilas each prefix's roads lie in come from the road map itself (pub_next.road, every
--     code since round 2; a prefix's upazila holds 90% or more of its roads, a prefix of an upazila
--     split since the survey spans two);
--   * a record that names an upazila (a row at P3/P4) keeps a code only when one of the prefix's
--     upazilas is one it names; a record placed only in a district, only when a prefix upazila lies
--     in that district; a record with no place, only when it lies in the buying office's district.
--     Otherwise the code is dropped (road_id_other_upazila).
-- A checked code on a record with no pin or line (best place P3 or coarser) gives the road (P2,
-- evidence road_cited, source title_text) under the rules lines already follow (30_place.sql): not
-- a network (10+ pieces, or over 20 km when the title states no chainage or a stretch under a tenth
-- of it), a scattered code only by its pieces in the checked upazila, not more than about 2 km
-- (0.02 degrees) from that upazila's outline, nor from the union the record names when it names one.
-- The line is drawn only when its name in LGED's map is the road the record names
-- (etl.road_name_agrees, as for the warehouse's lines in 30_place.sql): otherwise road_name_differs
-- or road_name_unchecked (the map's road has no name), and nothing is added - the code itself may be
-- the mistyped part. (Second independent check of L1, 10 Dec 2026: of 100,810 citations that passed
-- every other test, 205 name the road.)
-- A checked code that cannot be drawn (not in the map, a network, scattered or far) still gives its
-- upazila (P4, evidence road_id_upazila) to a record placed no finer than its district, when the
-- prefix has one upazila.

drop table if exists bld.road_prefix, bld.road_cite, bld.road_cite_judged, bld.road_renum_item, bld.road_renum_cand, bld.road_renum,
                     bld.road_unit_cite, bld.road_derived_cand, bld.road_derived;
delete from bld.record_place where method in ('road_cited', 'road_code_renumbered', 'road_code_derived');
\timing on

create table bld.road_prefix as
select left(r.road_code, 5) as prefix, coalesce(pc.cur_id, r.upazila_id) as upazila_id, up.district_id,
       count(*) as n_roads,
       count(*)::numeric / sum(count(*)) over (partition by left(r.road_code, 5)) as share
  from pub_next.road r
  left join bld.place_cur pc on pc.place_id = r.upazila_id
  left join bld.place_up up on up.place_id = coalesce(pc.cur_id, r.upazila_id)
 where r.upazila_id is not null
   -- (the file's own codes only: an uncoded unit's road has a lged2014: key, card RD1, and its
   -- derived prefix is read below, under its own gate)
   and r.code_basis = 'file'
 group by 1, 2, 3;
create index on bld.road_prefix (prefix);

create table bld.road_cite as
select r.record_id, c.seq, c.road_code, etl.stated_length_m(r.title_en) as stated_m,
       ' ' || public.dm_norm(r.title_en) || ' ' as title_norm,
       concat_ws(' . ', r.title_en, r.title_bn, r.description) as txt
  from pub_next.record r, lateral etl.road_ids(r.title_en) c
 where r.kind in ('contract', 'tender', 'plan') and r.title_en ~ '[0-9]{9}';
create index on bld.road_cite (record_id);

create table bld.road_cite_judged as
with have as (
  select rp.record_id, min(rp.precision) as best,
         array_agg(distinct up.upazila_id) filter (where rp.precision between 3 and 4 and up.upazila_id is not null) as upazilas,
         array_agg(distinct rp.place_id) filter (where rp.precision = 3) as unions,
         array_agg(distinct up.district_id) filter (where rp.precision <= 5 and up.district_id is not null) as districts,
         max(rp.office_district_id) as office_district
    from bld.record_place rp left join bld.place_up up using (place_id)
   where rp.record_id in (select record_id from bld.road_cite)
   group by rp.record_id
), pre as (
  select c.*, h.best, h.upazilas, h.unions, h.districts, h.office_district,
         x.prefix_upazilas, x.prefix_districts, x.prefix_upazila
    from bld.road_cite c
    join have h using (record_id)
    left join lateral (
      select array_agg(p.upazila_id order by p.share desc) filter (where p.share >= 0.1) as prefix_upazilas,
             array_agg(distinct p.district_id) filter (where p.share >= 0.1) as prefix_districts,
             min(p.upazila_id) filter (where p.share >= 0.9) as prefix_upazila
        from bld.road_prefix p where p.prefix = left(c.road_code, 5)) x on true
), checked as (
  select p.*,
         case when p.prefix_upazilas is null then null
              -- (or a prefix upazila the title itself names, inside a district the record is in:
              -- "… under Matlab Uttar Upazila, Chandpur (Road ID: 413765130)" that the warehouse
              -- placed in Matlab Dakkhin; second check of L1, P-2875)
              when p.upazilas is not null then
                coalesce((select u from unnest(p.prefix_upazilas) u where u = any (p.upazilas) limit 1),
                         (select u from unnest(p.prefix_upazilas) u join bld.place_up up on up.place_id = u
                           where up.district_id = any (p.districts)
                             and exists (select 1 from pub_next.place_alias a
                                          where a.place_id = u and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 4
                                            and p.title_norm like '% ' || a.alias_norm || ' %'
                                            -- (not a district's name: "District: Pabna" is not Pabna Sadar)
                                            and not exists (select 1 from bld.alias_cur d join pub_next.place dp on dp.place_id = d.place_id
                                                             where d.alias_norm = a.alias_norm and dp.tier in ('district', 'division'))
                                            and a.alias_norm not in ('sadar', 'sador', 'sodor', 'north', 'south', 'east', 'west', 'uttar', 'dakshin', 'purba', 'paschim'))
                           limit 1))
              when p.districts is not null then
                case when p.prefix_districts && p.districts then
                  coalesce(p.prefix_upazila, (select u from unnest(p.prefix_upazilas) u
                                                join bld.place_up up on up.place_id = u where up.district_id = any (p.districts) limit 1)) end
              when p.office_district = any (p.prefix_districts) then
                coalesce(p.prefix_upazila, (select u from unnest(p.prefix_upazilas) u
                                              join bld.place_up up on up.place_id = u where up.district_id = p.office_district limit 1))
         end as checked_upazila,
         case when p.upazilas is not null then 'named_upazila' when p.districts is not null then 'named_district'
              else 'office_district' end as checked_by
    from pre p
), drawn as (
  select c.*, r.road_code is not null as in_map, r.name as road_name, r.road_type, r.length_m, r.n_parts, r.scattered,
         case when r.road_code is null or c.checked_upazila is null then null
              when r.scattered then (select st_multi(st_collect(d.geom))::geometry(MultiLineString, 4326)
                                       from st_dump(r.geom) d join pub_next.place u on u.place_id = c.checked_upazila
                                      where u.geom is not null and st_intersects(d.geom, u.geom))
              else r.geom end as geom
    from checked c left join pub_next.road r on r.road_code = c.road_code
)
select d.record_id, d.seq, d.road_code, d.stated_m, d.best, d.checked_by, d.checked_upazila, d.prefix_upazila,
       d.in_map, d.road_name, d.road_type, d.length_m, d.geom, d.unions,
       case when d.best <= 2 then 'record_has_pin_or_line'
            when d.prefix_upazilas is null then 'prefix_unknown'
            when d.checked_upazila is null then 'road_id_other_upazila'
            when not d.in_map then 'not_in_map'
            when d.n_parts >= 10 or (d.length_m > 20000 and (d.stated_m is null or d.length_m > 10 * d.stated_m)) then 'road_network'
            when d.geom is null then 'road_code_scattered_outside_upazila'
            when not exists (select 1 from pub_next.place u where u.place_id = d.checked_upazila and u.geom is not null
                               and st_dwithin(d.geom, u.geom, 0.02)) then 'road_far_from_named_upazila'
            when d.unions is not null and not exists (select 1 from pub_next.place u where u.place_id = any (d.unions)
                                                        and (u.geom is null or st_dwithin(d.geom, u.geom, 0.02))) then 'road_far_from_named_union'
            -- the line's name in LGED's map must be the road the record names, as for the
            -- warehouse's lines (30_place.sql, bld.wl_road_name)
            -- (in a title of several items, the item that cites the code: etl.road_item_text)
            when etl.road_name_agrees(d.road_name, etl.road_item_text(d.txt, d.road_code)) is false then 'road_name_differs'
            when etl.road_name_agrees(d.road_name, etl.road_item_text(d.txt, d.road_code)) is null then 'road_name_unchecked'
            else 'road_cited' end as status
  from drawn d;
create index on bld.road_cite_judged (record_id);

-- the rows, while the gate is on
insert into bld.record_place (record_id, precision, place_id, geom, road_code, evidence, confidence, source,
                              differs_from_office, office_district_id, method, licence, role, how)
select j.record_id, 2, j.checked_upazila, j.geom, j.road_code, 'road_cited',
       case when j.checked_by = 'named_upazila' then 'high' else 'medium' end, 'title_text',
       up.district_id is distinct from od.office_district_id, od.office_district_id,
       'road_cited', 'lged', 'site',
       jsonb_build_object('method', 'road_cited', 'code', j.road_code, 'road_name', j.road_name, 'road_type', j.road_type,
                          'length_m', round(j.length_m), 'checked_by', j.checked_by, 'prefix', left(j.road_code, 5))
  from bld.road_cite_judged j
  join bld.place_up up on up.place_id = j.checked_upazila
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
 where j.status = 'road_cited'
   and coalesce((select enabled from app.loc_gate where method = 'road_cited'), false);

-- Method 1, renumbered codes (card B5b, 24 Dec 2026; docs/LOCATE.md method 1 "Renumbered codes",
-- gate road_code_renumbered). LGED's road map (pub_next.road, the 2014 file) numbers each upazila's
-- roads as LGED did then; titles cite today's codes, and roads added since moved the serials: a
-- road cited as serial N is often the map's N+k, k from 1 to about 60 (card B5a, LGED-ROAD-ID:
-- 29.6% of a seeded 800 refused citations found that way). So a citation the name check or the
-- map refused (road_name_differs, road_name_unchecked, not_in_map) is looked for again among the
-- map's roads of the same prefix and class (the first six digits) whose serial is 1 to 60 higher.
-- The name is the key, the code only says where to look (LGED's own road list, W5, shows the same):
-- the road is drawn only when exactly one of them has a name that agrees with the citing item
-- (etl.road_name_agrees on etl.road_item_text), two of that name's ends are in the item, at most
-- one is missing and never the road's first or last end (etl.road_name_agrees_firmly: a one-end name
-- such as "Kutakhali East Para Road" is too weak when the code is not the title's own; only a via or
-- a bracket may be missing), and the line passes every check a cited line passes (not
-- a network, a scattered code only by its pieces in the checked upazila, within about 2 km of that
-- upazila and of the union the record names). Never a road the record itself cites, never class
-- digits 0 or 9 (not road classes), never when the title lists items and the one citing the code was
-- not found, nor when the whole text cites two codes or more (etl.road_item_clear: on the whole text
-- another item's road agrees). Zero or several agreeing roads: nothing is added and the citation keeps
-- what it had. bld.road_renum_cand holds every agreeing road, bld.road_renum every
-- refused citation and its decision (the yields and the hand read come from there).
-- (the citing items in a table of their own, then the roads in parallel: written as one query, the
-- planner cut each item out of its text once per map road in the range, not once per citation, and
-- a materialized CTE would keep the join from running in parallel; 547 s on 25 Dec 2026, card R2)
create table bld.road_renum_item as
select j.record_id, j.seq, j.road_code, etl.road_item_text(c.txt, j.road_code) as item
  from bld.road_cite_judged j join bld.road_cite c using (record_id, seq)
 where j.status in ('road_name_differs', 'road_name_unchecked', 'not_in_map')
   and substr(j.road_code, 6, 1) between '1' and '5';
alter table bld.road_renum_item set (parallel_workers = 4);
analyze bld.road_renum_item;
set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
create table bld.road_renum_cand as
select f.record_id, f.seq, f.road_code, r.road_code as map_code,
       right(r.road_code, 3)::int - right(f.road_code, 3)::int as k,
       etl.road_name_agrees_firmly(r.name, f.item) as firm
  from bld.road_renum_item f
  -- (codes are nine digits, so a text range is the serial range, on the road map's key)
  join pub_next.road r
    on r.road_code > f.road_code
   and r.road_code <= left(f.road_code, 6) || to_char(least(right(f.road_code, 3)::int + 60, 999), 'FM000')
 where r.name is not null and r.code_basis = 'file'
   and etl.road_name_agrees(r.name, f.item)
   and not exists (select 1 from bld.road_cite o where o.record_id = f.record_id and o.road_code = r.road_code);
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;
create index on bld.road_renum_cand (record_id, seq);

create table bld.road_renum as
with n as (
  select record_id, seq, count(*) as n_agree, count(*) filter (where firm) as n_firm
    from bld.road_renum_cand group by 1, 2
), one as (
  select j.record_id, j.seq, j.road_code, j.status as cited_status, j.stated_m, j.checked_by, j.checked_upazila, j.unions,
         etl.road_item_clear(t.txt, j.road_code) as item_clear, n.n_agree, n.n_firm, c.map_code, c.k, c.firm,
         r.name as road_name, r.road_type, r.length_m, r.n_parts,
         case when r.road_code is null then null
              when r.scattered then (select st_multi(st_collect(d.geom))::geometry(MultiLineString, 4326)
                                       from st_dump(r.geom) d join pub_next.place u on u.place_id = j.checked_upazila
                                      where u.geom is not null and st_intersects(d.geom, u.geom))
              else r.geom end as geom
    from bld.road_cite_judged j
    join bld.road_cite t using (record_id, seq)
    left join n using (record_id, seq)
    left join bld.road_renum_cand c on c.record_id = j.record_id and c.seq = j.seq and n.n_agree = 1
    left join pub_next.road r on r.road_code = c.map_code
   where j.status in ('road_name_differs', 'road_name_unchecked', 'not_in_map')
)
select o.record_id, o.seq, o.road_code, o.cited_status, o.checked_by, o.checked_upazila, o.n_agree, o.n_firm,
       o.map_code, o.k, o.road_name, o.road_type, o.length_m, o.geom,
       case when substr(o.road_code, 6, 1) not between '1' and '5' then 'renum_not_a_road_class'
            when not o.item_clear then 'renum_item_unclear'
            when o.n_agree is null then 'renum_none'
            when o.n_agree > 1 then 'renum_several'
            when not o.firm then 'renum_name_weak'
            when o.n_parts >= 10 or (o.length_m > 20000 and (o.stated_m is null or o.length_m > 10 * o.stated_m)) then 'road_network'
            when o.geom is null then 'road_code_scattered_outside_upazila'
            when not exists (select 1 from pub_next.place u where u.place_id = o.checked_upazila and u.geom is not null
                               and st_dwithin(o.geom, u.geom, 0.02)) then 'road_far_from_named_upazila'
            when o.unions is not null and not exists (select 1 from pub_next.place u where u.place_id = any (o.unions)
                                                        and (u.geom is null or st_dwithin(o.geom, u.geom, 0.02))) then 'road_far_from_named_union'
            else 'road_code_renumbered' end as status
  from one o;
create index on bld.road_renum (record_id);

-- the rows, while the gate is on (a record whose two citations lead to the same road gets it once)
insert into bld.record_place (record_id, precision, place_id, geom, road_code, evidence, confidence, source,
                              differs_from_office, office_district_id, method, licence, role, how)
select distinct on (j.record_id, j.map_code) j.record_id, 2, j.checked_upazila, j.geom, j.map_code, 'road_code_renumbered',
       'medium', 'title_text',
       up.district_id is distinct from od.office_district_id, od.office_district_id,
       'road_code_renumbered', 'lged-renum', 'site',
       jsonb_build_object('method', 'road_code_renumbered', 'code', j.road_code, 'map_code', j.map_code, 'k', j.k,
                          'road_name', j.road_name, 'road_type', j.road_type, 'length_m', round(j.length_m),
                          'checked_by', j.checked_by, 'prefix', left(j.road_code, 5))
  from bld.road_renum j
  join bld.place_up up on up.place_id = j.checked_upazila
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
 where j.status = 'road_code_renumbered'
   and coalesce((select enabled from app.loc_gate where method = 'road_code_renumbered'), false)
 order by j.record_id, j.map_code, j.seq;

insert into bld.record_place (record_id, precision, place_id, evidence, confidence, source,
                              differs_from_office, office_district_id, method, licence, how)
select distinct on (j.record_id, j.prefix_upazila) j.record_id, 4, j.prefix_upazila, 'road_id_upazila', 'medium', 'title_text',
       up.district_id is distinct from od.office_district_id, od.office_district_id,
       'road_cited', 'lged',
       jsonb_build_object('method', 'road_cited', 'code', j.road_code, 'road_name', j.road_name, 'drawn', false,
                          'why_not_drawn', j.status, 'checked_by', j.checked_by, 'prefix', left(j.road_code, 5))
  from bld.road_cite_judged j
  join bld.place_up up on up.place_id = j.prefix_upazila
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
 where j.status in ('not_in_map', 'road_network', 'road_code_scattered_outside_upazila', 'road_far_from_named_upazila')
   and j.best >= 5 and j.checked_upazila = j.prefix_upazila
   -- not beside a line the same record now has
   and not exists (select 1 from bld.road_cite_judged o where o.record_id = j.record_id and o.status = 'road_cited')
   and not exists (select 1 from bld.record_place o where o.record_id = j.record_id and o.method = 'road_code_renumbered')
   and coalesce((select enabled from app.loc_gate where method = 'road_cited'), false)
 order by j.record_id, j.prefix_upazila, j.seq;

-- Method 1, derived codes (card RD1, 25 Dec 2026; docs/LOCATE.md "Roads of the uncoded upazilas",
-- gate road_code_derived). 88 units of LGED's 2014 road file (whole upazilas: all of Mymensingh,
-- Kishoreganj, Jhenaidah, …) carry no road codes, only each road's class and serial; their roads are
-- in the road map under a key that is no LGED ID (etl/places/build_road.sql, code_basis 'none'). A
-- unit whose prefix the titles confirm (etl.road_unit_status) gets for each road a derived code,
-- prefix + class + serial (etl.road_code_derived, code_basis 'derived'). That number is DeshMap's
-- reading, never proof: as for renumbered codes, a citation is looked for among the unit's roads
-- whose derived serial is 0 to 60 higher, and is drawn only when exactly one of them has a name that
-- agrees firmly with the citing item, with a first or last end found not only in the title's place
-- tags (etl.road_name_beyond_tag: "… [JHENAIDAH-S]" names the upazila, not a road's end), and the
-- line passes every check a cited line passes. The citation must also lie where the record is: the
-- unit's upazila is one the record names (P3/P4). A record placed no finer than a district, or not
-- at all, is not drawn this way (in the dry run of 25 Dec 2026 every would-draw citation was in a
-- named upazila; a district or the office's district says too little about which upazila's
-- numbering a code follows). The units' verdicts and the derived codes are written every build
-- (pub_next.road_unit, pub_next.road: the facts, whatever the gate); rows go to record_place only
-- while the gate road_code_derived is on. bld.road_unit_cite holds the titles' prefixes per upazila,
-- bld.road_derived_cand every agreeing road, bld.road_derived every citation and its decision.
select to_regclass('pub_next.road_unit') is not null and exists (select 1 from information_schema.columns
        where table_schema = 'pub_next' and table_name = 'road' and column_name = 'code_basis') as rd1_have_units \gset
\if :rd1_have_units
-- The prefixes the titles cite, by the upazilas their records are placed in (not by the P4 a code's
-- own prefix gave: that would confirm the prefix with itself).
create table bld.road_unit_cite as
select u.upazila_id, left(c.road_code, 5) as prefix, count(*)::int as n
  from bld.road_cite c
  join (select distinct rp.record_id, up.upazila_id
          from bld.record_place rp join bld.place_up up using (place_id)
         where rp.precision between 3 and 4 and up.upazila_id is not null
           and rp.method is distinct from 'road_cited') u using (record_id)
 group by 1, 2;

update pub_next.road_unit
   set cited_prefix = null, cited_n = null, cited_total = null, status = null, derived_prefix = null;
with top as (
  select distinct on (upazila_id) upazila_id, prefix, n, sum(n) over (partition by upazila_id)::int as total
    from bld.road_unit_cite order by upazila_id, n desc, prefix
), j as (
  select u.district_2014, u.upazila_2014, t.prefix, t.n, t.total,
         etl.road_unit_status(u.coded, u.share, u.bbs_prefix,
                              u.bbs_prefix in (select left(f.road_code, 5) from pub_next.road f where f.code_basis = 'file'),
                              (count(*) filter (where not u.coded) over (partition by u.bbs_prefix))::int,
                              t.prefix, t.n::int, t.total) as status,
         u.bbs_prefix
    from pub_next.road_unit u left join top t on t.upazila_id = u.place_id
)
update pub_next.road_unit u
   set cited_prefix = j.prefix, cited_n = j.n, cited_total = j.total, status = j.status,
       derived_prefix = case when j.status = 'derived' then j.bbs_prefix end
  from j where j.district_2014 = u.district_2014 and j.upazila_2014 = u.upazila_2014;

-- The derived codes (again from nothing: a copied road map keeps last night's), road by road: none
-- for a road of a refused unit, a road whose line lies mostly outside the unit's upazila, or a code
-- the file gives another road (refused, never merged); code_refused says which (etl.road_code_refused).
update pub_next.road set code_basis = 'none', code_derived = null, code_refused = null where code_basis <> 'file';
update pub_next.road r
   set code_refused = etl.road_code_refused(u.status, r.unit_share, etl.road_code_derived(u.derived_prefix, r.road_code),
                                            exists (select 1 from pub_next.road f where f.code_basis = 'file'
                                                       and f.road_code = etl.road_code_derived(u.derived_prefix, r.road_code)))
  from pub_next.road_unit u
 where r.code_basis = 'none' and u.district_2014 = r.unit_district and u.upazila_2014 = r.unit_upazila;
update pub_next.road set code_refused = 'unit_unknown' where code_basis = 'none' and code_refused is null
   and not exists (select 1 from pub_next.road_unit u where u.district_2014 = unit_district and u.upazila_2014 = unit_upazila);
update pub_next.road r
   set code_basis = 'derived', code_derived = etl.road_code_derived(u.derived_prefix, r.road_code)
  from pub_next.road_unit u
 where r.code_basis = 'none' and r.code_refused is null and u.status = 'derived'
   and u.district_2014 = r.unit_district and u.upazila_2014 = r.unit_upazila;
create index if not exists road_code_derived_idx on pub_next.road (code_derived) where code_derived is not null;
analyze pub_next.road;

create table bld.road_derived_cand as
with cited as materialized (
  select j.record_id, j.seq, j.road_code, u.district_2014, u.upazila_2014, etl.road_item_text(c.txt, j.road_code) as item
    from bld.road_cite_judged j
    join bld.road_cite c using (record_id, seq)
    join pub_next.road_unit u on u.status = 'derived' and u.derived_prefix = left(j.road_code, 5)
   where j.status = 'prefix_unknown' and substr(j.road_code, 6, 1) between '1' and '5'
)
select f.record_id, f.seq, f.road_code, r.road_code as map_key, r.code_derived as map_code,
       right(r.code_derived, 3)::int - right(f.road_code, 3)::int as k,
       etl.road_name_agrees_firmly(r.name, f.item) as firm
  from cited f
  join pub_next.road r
    on r.code_derived >= f.road_code
   and r.code_derived <= left(f.road_code, 6) || to_char(least(right(f.road_code, 3)::int + 60, 999), 'FM000')
   and r.unit_district = f.district_2014 and r.unit_upazila = f.upazila_2014
 where r.code_basis = 'derived' and r.name is not null
   and etl.road_name_agrees(r.name, f.item)
   and not exists (select 1 from bld.road_cite o where o.record_id = f.record_id and o.road_code = r.code_derived and o.seq <> f.seq);
create index on bld.road_derived_cand (record_id, seq);

create table bld.road_derived as
with cited as (
  select j.record_id, j.seq, j.road_code, j.stated_m, j.best, j.unions, u.place_id as unit_upazila
    from bld.road_cite_judged j
    join pub_next.road_unit u on u.status = 'derived' and u.derived_prefix = left(j.road_code, 5)
   where j.status = 'prefix_unknown'
), have as (
  -- the upazilas the record is placed in (P3/P4), as method 1 reads them
  select rp.record_id, array_agg(distinct up.upazila_id) as upazilas
    from bld.record_place rp join bld.place_up up using (place_id)
   where rp.record_id in (select record_id from cited) and rp.method is distinct from 'road_cited'
     and rp.precision between 3 and 4 and up.upazila_id is not null
   group by rp.record_id
), checked as (
  select c.*, case when c.unit_upazila = any (h.upazilas) then 'named_upazila' end as checked_by
    from cited c left join have h using (record_id)
), n as (
  select record_id, seq, count(*) as n_agree, count(*) filter (where firm) as n_firm
    from bld.road_derived_cand group by 1, 2
), one as (
  select c.*, etl.road_item_clear(t.txt, c.road_code) as item_clear, n.n_agree, n.n_firm, d.map_key, d.map_code, d.k, d.firm,
         case when d.firm then etl.road_name_beyond_tag(r.name, etl.road_item_text(t.txt, c.road_code)) end as beyond_tag,
         r.name as road_name, r.road_type, r.length_m, r.n_parts,
         case when r.road_code is null then null
              when r.scattered then (select st_multi(st_collect(x.geom))::geometry(MultiLineString, 4326)
                                       from st_dump(r.geom) x join pub_next.place u on u.place_id = c.unit_upazila
                                      where u.geom is not null and st_intersects(x.geom, u.geom))
              else r.geom end as geom
    from checked c
    join bld.road_cite t using (record_id, seq)
    left join n using (record_id, seq)
    left join bld.road_derived_cand d on d.record_id = c.record_id and d.seq = c.seq and n.n_agree = 1
    left join pub_next.road r on r.road_code = d.map_key
)
select o.record_id, o.seq, o.road_code, o.checked_by, o.unit_upazila as checked_upazila, o.n_agree, o.n_firm,
       o.map_key, o.map_code, o.k, o.road_name, o.road_type, o.length_m, o.geom,
       case when substr(o.road_code, 6, 1) not between '1' and '5' then 'derived_not_a_road_class'
            when o.checked_by is null then 'derived_other_upazila'
            when not o.item_clear then 'derived_item_unclear'
            when o.n_agree is null then 'derived_none'
            when o.n_agree > 1 then 'derived_several'
            when not o.firm then 'derived_name_weak'
            when not o.beyond_tag then 'derived_end_only_in_tag'
            when o.n_parts >= 10 or (o.length_m > 20000 and (o.stated_m is null or o.length_m > 10 * o.stated_m)) then 'road_network'
            when o.geom is null then 'road_code_scattered_outside_upazila'
            when not exists (select 1 from pub_next.place u where u.place_id = o.unit_upazila and u.geom is not null
                               and st_dwithin(o.geom, u.geom, 0.02)) then 'road_far_from_named_upazila'
            when o.unions is not null and not exists (select 1 from pub_next.place u where u.place_id = any (o.unions)
                                                        and (u.geom is null or st_dwithin(o.geom, u.geom, 0.02))) then 'road_far_from_named_union'
            else 'road_code_derived' end as status
  from one o;
create index on bld.road_derived (record_id);

-- the rows, while the gate is on (a record whose two citations lead to the same road gets it once).
-- The row's road_code is the map's key ('lged2014:…'), never shown as an LGED ID; `how` keeps the
-- title's code and the derived one.
insert into bld.record_place (record_id, precision, place_id, geom, road_code, evidence, confidence, source,
                              differs_from_office, office_district_id, method, licence, role, how)
select distinct on (j.record_id, j.map_key) j.record_id, 2, j.checked_upazila, j.geom, j.map_key, 'road_code_derived',
       'medium', 'title_text',
       up.district_id is distinct from od.office_district_id, od.office_district_id,
       'road_code_derived', 'lged-renum', 'site',
       jsonb_build_object('method', 'road_code_derived', 'code', j.road_code, 'map_code', j.map_code, 'k', j.k,
                          'road_name', j.road_name, 'road_type', j.road_type, 'length_m', round(j.length_m),
                          'checked_by', j.checked_by, 'prefix', left(j.road_code, 5))
  from bld.road_derived j
  join bld.place_up up on up.place_id = j.checked_upazila
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
 where j.status = 'road_code_derived'
   and not exists (select 1 from bld.record_place o where o.record_id = j.record_id and o.precision <= 2)
   and coalesce((select enabled from app.loc_gate where method = 'road_code_derived'), false)
 order by j.record_id, j.map_key, j.seq;

\echo step 36: uncoded units of the 2014 road file (card RD1): verdicts, roads given a derived code
select coded, status, count(*) as units, sum(n_segments) as segments from pub_next.road_unit group by 1, 2 order by 1, 3 desc;
select code_basis, code_refused, count(*) as roads, count(name) as named from pub_next.road group by 1, 2 order by 1, 3 desc;
\echo step 36: derived codes (gate road_code_derived; the would-draw rows are status road_code_derived)
select status, count(*) as citations, count(distinct record_id) as records from bld.road_derived group by 1 order by 2 desc;
\else
\echo step 36: no pub_next.road_unit or code_basis (a road map from before card RD1): no derived codes
\endif

analyze bld.record_place;

\echo step 36 location engine: method 1, road IDs cited in titles (rows added only while the gate is on)
select status, count(*) as citations, count(distinct record_id) as records, count(distinct road_code) as codes
  from bld.road_cite_judged group by 1 order by 2 desc;
\echo step 36: renumbered codes (gate road_code_renumbered; the would-draw rows are status road_code_renumbered)
select status, count(*) as citations, count(distinct record_id) as records from bld.road_renum group by 1 order by 2 desc;
select case when k <= 5 then k::text when k <= 10 then '6-10' when k <= 20 then '11-20' when k <= 40 then '21-40' else '41-60' end as k,
       count(*) as citations
  from bld.road_renum where status = 'road_code_renumbered' group by 1 order by min(k);
select evidence, precision, count(*) as rows, count(distinct record_id) as records
  from bld.record_place where method in ('road_cited', 'road_code_renumbered', 'road_code_derived') group by 1, 2 order by 1, 2;

-- =============================================================================================
-- Method 3. A named institution matched to a gazetteer point (docs/LOCATE.md "Method 3", "Tiers").
-- Reads gz (etl/gz/run.sh; nothing happens while it is not loaded) and app.loc_gate; writes
-- bld.m3_* (every query, candidate and decision: the yields and the samples come from there) and,
-- only while gazetteer_a / gazetteer_b are on, P1 rows (evidence site_gazetteer) to bld.record_place.
--   which records  not an R1 kind; no pin or line yet; a site work type (not road, bridge, embankment); not a
--                  purchase (etl.is_purchase); every institution its title names read
--                  (etl.site_phrase, all_items): a multi-site title is placed whole or not at all
--   search area    the unions it is placed in (P3) plus 2 km, else its upazilas (P4) plus 1 km;
--                  a record placed only in a district is never matched
--   candidates     gz features with site_ok and a point, of a kind etl.site_type_match allows,
--                  whose core is the same name (equal, same consonant skeleton, Bangla against
--                  Latin skeleton, one inside the other with the extra words in the title, or a
--                  trigram similarity of 0.4 or more)
--   uniqueness     clusters of a fitting kind in the record's upazila with a name score of 0.6
--                  or more, plus look-alikes in the BANBEIS / DGHS name lists: u must be 1; a
--                  weak name (common words only) also needs no other feature of any kind in the
--                  upazila sharing its core or skeleton (bld.m3_weak)
--   tiers          A: s_name >= 0.9, same kind, inside the named union (or the upazila when that
--                  is the record's place), u = 1, no flag; B: s_name >= 0.75, a fitting kind,
--                  u = 1, in the record's upazila, inside the union or corroborated (a second
--                  independent source in the cluster, or the feature's village - not its own name -
--                  written in the title); else C (for agent sessions) or none. Names whose
--                  distinguishing words differ (etl.inst_marks) score 0.7 at most
--   coordinate     the cluster's OpenStreetMap point, else DeshMap's typed pin, else the LGED
--                  survey's point - shown only while the gate gazetteer_lged_coords is on (the
--                  survey's licence is unclear: open owner decision 7)
--   after          a typed pin of the same work within 150 m keeps its row and is corroborated
--                  (corroborated_by); more than 150 m away the match is dropped, more than 500 m
--                  away it is logged in bld.loc_conflict; coordinates typed in the work's records
--                  that a pin check refused count the same way when they lie outside the record's
--                  upazilas (inside, only logged; never corroborating); a feature
--                  matched by records that name different institutions or unions is dropped for
--                  all of them
-- LOC_EVAL=1 (etl/build/build.sh passes -v loc_eval=1) also runs the back-test: works with one
-- typed pin, their title read with the coordinates removed, placed only from the text
-- (etl.read_place), matched without DeshMap pins of the same work or of identical titles;
-- scripts/loc-eval.ts reads bld.m3_eval and records the gates.

drop table if exists bld.m3_rec, bld.m3_tn, bld.m3_t1, bld.m3_title, bld.m3_union_skel, bld.m3_qk, bld.m3_buf, bld.m3_place_f, bld.m3_kind, bld.m3_pair, bld.m3_pair1, bld.m3_kcand, bld.m3_phrase, bld.m3_area, bld.m3_query, bld.m3_cand, bld.m3_best,
  bld.m3_judged, bld.m3_accept, bld.m3_eval, bld.loc_conflict, bld.m3_busy, bld.m3_weak,
  bld.m3_item, bld.m3_item_anc, bld.m3_item_cand, bld.m3_item_own, bld.m3_item_member, bld.m3_item_cj, bld.m3_item_payload;
delete from bld.record_place where method in ('gazetteer_a', 'gazetteer_b');
create table bld.loc_conflict (record_id text, work_id bigint, feature_id text, typed_record_id text, distance_m numeric, reason text);

select to_regclass('gz.feature') is not null as have_gz \gset
\if :have_gz
\else
\echo step 36: gz is not loaded (etl/gz/run.sh); method 3 is skipped
\endif
\if :{?loc_eval}
\else
\set loc_eval 0
\endif

\if :have_gz
-- the records in reach (a cheap word filter first: the reader is slow and most titles name no institution)
create table bld.m3_rec as
select r.record_id, r.work_id, coalesce(r.title_en, r.title_bn) as title, r.procurement_nature as nature,
       not exists (select 1 from bld.record_place rp where rp.record_id = r.record_id and rp.precision <= 2) as unplaced
  from pub_next.record r
 -- R1: an award, order or project of these sources is never drawn (none of them gives a site; the
 -- 24 Dec 2026 nightly failed on six World Bank contracts pinned here once gazetteer_a was on)
 where not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
   and coalesce(r.title_en, r.title_bn) ~* '\m(school|college|madras|madrsa|mosque|masjid|mosjid|moszid|eid|idgah|grave|goro|kabar|kobor|mandir|mondir|temple|church|pagoda|kyang|bazar|bazaar|hat|haat|ghat|market|growth|health|clinic|hospital|parishad|complex|uzhc|uhc|fwc|gps|bidyal|biddyal|bidyapith|academy|cyc|syc|chayc|shel+ter|sel+ter|shal+ter|kendr)|বিদ্যালয়|কলেজ|মাদ্রাসা|মাদরাসা|মসজিদ|ঈদগাহ|কবরস্থান|মন্দির|বাজার|হাট|ঘাট|ক্লিনিক|হাসপাতাল|পরিষদ|কেন্দ্র|সাইক্লোন|শেল্টার|সেল্টার';
-- (the back-test reads the records that have a typed pin; production only the ones without a pin or line)
delete from bld.m3_rec where not unplaced and not :loc_eval::bool;
create index on bld.m3_rec (record_id);

-- the slow readers once per distinct text, in parallel (a regular table: temporary ones are not read
-- by parallel workers)
set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
set parallel_tuple_cost = 0.001;
create table bld.m3_tn as select distinct title, nature from bld.m3_rec;
analyze bld.m3_tn;
-- (purchase in the same pass: an update of every row cannot run in parallel and wrote the table
-- twice, 51 s on 25 Dec 2026; card R2)
create table bld.m3_title as
select title, nature, work_type, etl.is_purchase(nature, work_type, title) as purchase
  from (select title, nature, etl.work_type(title, nature) as work_type from bld.m3_tn offset 0) t;
create index on bld.m3_title (title, nature);
analyze bld.m3_title;

create table bld.m3_t1 as
select distinct title from bld.m3_title where work_type not in ('road', 'bridge_culvert', 'irrigation_embankment') and not purchase;
-- (the planner gives a 54 MB table two workers, and etl.site_phrase is the slowest reader of the
-- step: 697 s on 25 Dec 2026 with two; card R2)
alter table bld.m3_t1 set (parallel_workers = 6);
set max_parallel_workers_per_gather = 6;
analyze bld.m3_t1;
create table bld.m3_phrase as
select t.title, p.seq, p.inst_name, p.inst_type, p.core, p.core_norm, p.village, p.union_name, p.ward, p.all_items, p.weak
  from bld.m3_t1 t, lateral etl.site_phrase(t.title) p;
set max_parallel_workers_per_gather = 4;   -- (six for that statement only)
alter table bld.m3_phrase add column n_parts int;
update bld.m3_phrase p set n_parts = x.n from (select title, count(*) as n from bld.m3_phrase group by 1) x where x.title = p.title;
create index on bld.m3_phrase (title);
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;
reset parallel_tuple_cost;

-- the place each record is in, from its rows at P3 / P4
create table bld.m3_area as
select rp.record_id,
       array_agg(distinct up.union_id) filter (where up.union_id is not null) as unions,
       array_agg(distinct up.upazila_id) filter (where up.upazila_id is not null) as upazilas
  from bld.record_place rp join bld.place_up up using (place_id)
 where rp.precision between 3 and 4 and rp.record_id in (select record_id from bld.m3_rec where unplaced)
 group by rp.record_id;

-- the queries: one per institution of each record (production), and the back-test's
create table bld.m3_query (
  qid bigserial primary key, eval bool not null, record_id text not null, work_id bigint, title text,
  part int, n_parts int, inst_name text, inst_type text, core text, core_norm text, village text, union_name text,
  unions text[], upazilas text[], truth geometry(Point, 4326), truth_evidence text, excl_work_id bigint, excl_titles text[],
  weak bool not null default false);

insert into bld.m3_query (eval, record_id, work_id, title, part, n_parts, inst_name, inst_type, core, core_norm, village, union_name, unions, upazilas, weak)
select false, r.record_id, r.work_id, r.title, p.seq, p.n_parts, p.inst_name, p.inst_type, p.core, p.core_norm, p.village, p.union_name,
       a.unions, a.upazilas, p.weak
  from bld.m3_rec r
  join bld.m3_title t on t.title = r.title and t.nature is not distinct from r.nature
  join bld.m3_phrase p on p.title = r.title
  join bld.m3_area a on a.record_id = r.record_id
 where r.unplaced and not t.purchase and t.work_type not in ('road', 'bridge_culvert', 'irrigation_embankment')
   and p.all_items and a.upazilas is not null;

\if :loc_eval
-- the back-test: one record per work with exactly one typed pin (DeshMap's or the warehouse's
-- reading of coordinates written in the record), whose title names exactly one institution
create temp table m3_ev as
select distinct on (r.work_id) r.record_id, r.work_id, r.title, rp.geom as truth, rp.evidence,
       rp.office_district_id
  from bld.m3_rec r
  join bld.record_place rp on rp.record_id = r.record_id and rp.precision = 1
   and rp.evidence in ('gps_confirmed', 'pin_union_from_text', 'gps_text') and geometrytype(rp.geom) = 'POINT'
  join bld.m3_title t on t.title = r.title and t.nature is not distinct from r.nature
 where not r.unplaced and not t.purchase and t.work_type not in ('road', 'bridge_culvert', 'irrigation_embankment')
   and (select count(*) from bld.record_place o join pub_next.record ro using (record_id)
         where ro.work_id = r.work_id and o.precision = 1) = (select count(*) from pub_next.record ro join bld.record_place o using (record_id)
         where ro.work_id = r.work_id and o.precision = 1 and st_dwithin(o.geom, rp.geom, 0.0002))
   and exists (select 1 from bld.m3_phrase p where p.title = r.title and p.n_parts = 1 and p.all_items)
 order by r.work_id, r.record_id;
-- the text without its coordinates, read by the sharpening matcher (the office's district as the search area)
drop table if exists bld.rp_in;
create table bld.rp_in as
select e.record_id as id,
       -- (and without the institution's own name: "Bera Dulia Jame Mosque" does not say Bera upazila)
       btrim(regexp_replace(regexp_replace(replace(e.title, (select p.inst_name from bld.m3_phrase p where p.title = e.title limit 1), ' '),
         '(?i)\m(lat|long|lon|log|lng|gps|latitude|longitude|logitude|lattitude|longtitude)\w*\s*[:=\-]?\s*[0-9.°º''"\s,]*', ' ', 'g'),
         '[0-9]+\s*\.\s*[0-9]{3,}', ' ', 'g')) as txt,
       e.office_district_id as office_district, null::text[] as districts, r.office_name, null::text[] as p4_places, false as as_address
  from m3_ev e join pub_next.record r using (record_id);
select etl.read_place();
insert into bld.m3_query (eval, record_id, work_id, title, part, n_parts, inst_name, inst_type, core, core_norm, village, union_name,
                          unions, upazilas, truth, truth_evidence, excl_work_id, excl_titles, weak)
select true, e.record_id, e.work_id, e.title, 1, 1, p.inst_name, p.inst_type, p.core, p.core_norm, p.village, p.union_name, a.unions, a.upazilas,
       e.truth, e.evidence, e.work_id,
       (select array_agg(distinct md5(public.dm_norm(coalesce(ro.title_en, ro.title_bn)))) from pub_next.record ro where ro.work_id = e.work_id),
       p.weak
  from m3_ev e
  join bld.m3_phrase p on p.title = e.title and p.n_parts = 1
  -- the finest places the text names (a place holding another one it names is dropped), at most three
  join (select o.id, array_agg(distinct up.union_id) filter (where up.union_id is not null) as unions,
               array_agg(distinct up.upazila_id) filter (where up.upazila_id is not null) as upazilas
          from bld.rp_out o join bld.place_up up using (place_id)
         where o.tier in ('union', 'pourashava', 'upazila', 'city_corporation')
           and not exists (select 1 from bld.rp_out o2 join bld.place_up u2 using (place_id)
                            where o2.id = o.id and o2.place_id <> o.place_id and u2.upazila_id = o.place_id and u2.union_id is not null)
         group by o.id having count(distinct o.place_id) <= 3) a on a.id = e.record_id
 where a.upazilas is not null;
select count(*) as backtest_works_with_one_typed_pin, (select count(*) from bld.m3_query where eval) as placed_by_text
  from m3_ev;
\endif

-- candidates: a fitting kind, a close name, in the record's upazilas or within the search area.
-- Built per distinct query (records of one work share title and place) and per place: the features
-- inside each searched place's buffer once (bld.m3_place_f), then joined to the queries by place and
-- kind, then scored by name. (The first version joined every query to every name-alike feature in
-- the country and measured each one's distance to the union outline: 8 minutes and not finished.)
alter table bld.m3_query add column qkey text;
update bld.m3_query set qkey = md5(concat_ws('|', core_norm, inst_type, unions::text, upazilas::text, public.dm_norm(title), eval,
                                             excl_work_id, excl_titles::text, union_name));
create index on bld.m3_query (qkey);
create table bld.m3_qk as
select distinct on (qkey) qkey, eval, core_norm, inst_type, unions, upazilas, ' ' || public.dm_norm(title) || ' ' as title_norm,
       left(public.dm_skel(regexp_replace(union_name, '\m(union|up|sadar|no)\M', '', 'gi')), 4) as union_skel,
       excl_work_id, excl_titles,
       public.dm_skel(core_norm) as q_skel, public.dm_bn_skel(core_norm) as q_bn_skel,
       etl.inst_marks(inst_name) as q_marks
  from bld.m3_query order by qkey;
create index on bld.m3_qk (qkey);

-- the unions' names by skeleton: a title naming "Nonikhir Union" never takes a feature in Kasalia
-- union, whatever place the record's rows give (the text's union is read by etl.site_phrase)
create table bld.m3_union_skel as
select distinct a.place_id, left(public.dm_skel(regexp_replace(a.alias_norm, '\m(union|sadar)\M', '', 'g')), 4) as skel
  from pub_next.place_alias a join pub_next.place p using (place_id)
 where p.tier in ('union', 'pourashava') and coalesce(a.source, '') <> 'acronym';
create index on bld.m3_union_skel (place_id);

-- the search areas: each union plus 2 km, each upazila plus 1 km
create table bld.m3_buf as
select p.place_id, case when p.tier in ('union', 'pourashava') then 'union' else 'upazila' end as tier,
       st_buffer(p.geom::geography, case when p.tier in ('union', 'pourashava') then 2000 else 1000 end)::geometry as buf
  from pub_next.place p
 where p.geom is not null
   and p.place_id in (select unnest(unions) from bld.m3_qk union select unnest(upazilas) from bld.m3_qk where unions is null);
create index on bld.m3_buf using gist (buf);
-- the features in each area, and every feature of each upazila (for uniqueness, the name lists too)
create table bld.m3_place_f as
select b.place_id, f.feature_id, f.kind, true as in_area
  from bld.m3_buf b join gz.feature f on f.pt is not null and f.site_ok and st_intersects(b.buf, f.pt);
create table bld.m3_kind as
select distinct q.inst_type, f.kind, etl.site_type_match(q.inst_type, f.kind) as type_match
  from (select distinct inst_type from bld.m3_qk) q cross join (select distinct kind from gz.feature) f
 where etl.site_type_match(q.inst_type, f.kind) is not null;

set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
-- (one pass: a union, then a group by, sorted 18 million pairs twice and wrote them twice; 137 s
-- on 25 Dec 2026; card R2)
create table bld.m3_pair1 as
select qkey, feature_id, bool_or(in_area) as in_area from (
select k.qkey, pf.feature_id, true as in_area
  from bld.m3_qk k
 cross join lateral unnest(coalesce(k.unions, k.upazilas)) a(place_id)
  join bld.m3_place_f pf on pf.place_id = a.place_id
  join bld.m3_kind mk on mk.inst_type = k.inst_type and mk.kind = pf.kind
union all
select k.qkey, f.feature_id, false
  from bld.m3_qk k
 cross join lateral unnest(k.upazilas) u(upazila_id)
  join gz.feature f on f.upazila_id = u.upazila_id
  join bld.m3_kind mk on mk.inst_type = k.inst_type and mk.kind = f.kind
-- (a feature both in the area and in the upazila: one row, in the area)
) p group by 1, 2;

create table bld.m3_kcand as
select c.* from (
  select p.qkey, f.feature_id, f.source_id, f.kind, f.cluster_id, f.site_ok, f.pt, f.union_id, f.upazila_id, f.village,
         f.flags, f.admin_conflict, f.core_norm, f.ext_ids, p.in_area, mk.type_match,
         case when f.core_norm = k.core_norm then 1.0
              -- (consonant skeletons collide - "Auwal Hawalader Bari" and "Ali Hawlader Bari" - so the
              -- names must also look alike)
              when length(k.q_skel) >= 3 and f.core_skel = k.q_skel and similarity(f.core_norm, k.core_norm) >= 0.5 then 0.9
              when (length(k.q_skel) >= 3 and f.core_bn_skel = k.q_skel)
                   or (length(k.q_bn_skel) >= 3 and (f.core_skel = k.q_bn_skel or f.core_bn_skel = k.q_bn_skel)) then 0.85
              -- one inside the other: the feature's extra words written in the title, or the title's
              -- extra words the feature's village ("Indukul Bottola Bazar" and "Bottola Bazar" in Indukul)
              when (string_to_array(f.core_norm, ' ') @> string_to_array(k.core_norm, ' ')
                    and not exists (select 1 from unnest(string_to_array(f.core_norm, ' ')) w where k.title_norm not like '% ' || w || ' %'))
                   or (string_to_array(k.core_norm, ' ') @> string_to_array(f.core_norm, ' ') and f.village is not null
                       and not exists (select 1 from unnest(string_to_array(k.core_norm, ' ')) w
                                        where w <> all (string_to_array(f.core_norm, ' ') || string_to_array(public.dm_norm(f.village), ' ')))) then 0.8
              -- (a trigram likeness alone reaches tier B at most: "Kaliganga" is not "Kaliganga Kali")
              else least(round(similarity(f.core_norm, k.core_norm)::numeric, 3), 0.85) end as s_name,
         k.unions is not null and f.union_id = any (k.unions) as in_union,
         f.upazila_id = any (k.upazilas) as in_upazila,
         k.q_marks, etl.inst_marks(concat_ws(' ', f.name_en, f.name_bn)) as f_marks,
         -- (the village corroborates only when it is not the institution's own name)
         etl.m3_village_corroborates(f.village, f.core_norm, k.title_norm) as village_in_title
    from bld.m3_pair1 p
    join bld.m3_qk k using (qkey)
    join gz.feature f using (feature_id)
    join bld.m3_kind mk on mk.inst_type = k.inst_type and mk.kind = f.kind
   where f.core_norm is not null
     -- not in another union than the one the title names
     and not (coalesce(length(k.union_skel), 0) >= 3 and f.union_id is not null
              and not exists (select 1 from bld.m3_union_skel us where us.place_id = f.union_id and us.skel = k.union_skel))
     -- the back-test never sees the pins of the same work or of the same title
     and not (k.eval and f.source_id = 'deshmap_pin'
              and ((f.ext_ids ->> 'work_id')::bigint = k.excl_work_id or (f.ext_ids ->> 'title_norm') = any (k.excl_titles)))
) c where c.s_name >= 0.4;
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;
-- names whose distinguishing words differ ("… Pilot Model Govt. High School" and "… Girls School",
-- "… Technical School & College" and "… Academy", "Moddho Kachubunia" and "Kochubunia";
-- etl.inst_marks) are look-alikes for uniqueness, never a match (independent check of L2)
update bld.m3_kcand set s_name = etl.m3_name_cap(s_name, q_marks, f_marks) where q_marks is distinct from f_marks;
create index on bld.m3_kcand (qkey);

-- a weak name (etl.site_phrase: common words only, "Baitul Noor", "Bari") is placed only when no other
-- feature of the record's upazilas, of any kind, shares its core or its skeleton (L2-fix review)
create table bld.m3_weak as
select k.qkey,
       (select count(distinct coalesce(f.cluster_id::text, f.feature_id))
          from gz.feature f
         where f.upazila_id = any (k.upazilas)
           and (f.core_norm = k.core_norm or (length(k.q_skel) >= 2 and f.core_skel = k.q_skel))
           and not (k.eval and f.source_id = 'deshmap_pin'
                    and ((f.ext_ids ->> 'work_id')::bigint = k.excl_work_id or (f.ext_ids ->> 'title_norm') = any (k.excl_titles)))) <= 1 as weak_unique
  from bld.m3_qk k
 where k.qkey in (select qkey from bld.m3_query where weak);
create index on bld.m3_weak (qkey);

-- per query (the records' rows of a distinct query share its candidates)
create table bld.m3_cand as
select q.qid, c.*, null::numeric as dist_out_m from bld.m3_query q join bld.m3_kcand c using (qkey);
create index on bld.m3_cand (qid);

-- per query: the clusters in the search area, uniqueness in the upazila, the best cluster
create table bld.m3_best as
with c as (
  select c.qid, c.feature_id, c.source_id, c.kind, c.site_ok, c.pt, c.union_id, c.upazila_id, c.core_norm, c.ext_ids,
         c.type_match, c.s_name, c.in_union, c.in_upazila, c.village_in_title, c.dist_out_m,
         coalesce(c.cluster_id, etl.stable_id(c.feature_id)) as cl,
         c.pt is not null and c.site_ok and c.in_area as in_area
    from bld.m3_cand c
), cl as (
  -- one row per cluster in the area: its best name score and kind, inside or not, its sources
  select qid, cl, max(s_name) as s_name,
         bool_or(type_match = 'exact') as type_exact,
         bool_or(in_union) as in_union, bool_or(in_upazila) as in_upazila, min(dist_out_m) as dist_out_m,
         bool_or(village_in_title) as village_in_title,
         count(distinct case when source_id = 'osm' and coalesce(ext_ids ->> 'source', '') ~* 'lged' then 'lged_edu' else source_id end) as n_sources,
         array_agg(distinct source_id) as sources
    from c where in_area group by qid, cl
), uniq as (
  -- clusters of a fitting kind in the upazila with a name score >= 0.6, and name-list look-alikes
  -- (a look-alike that a mapped cluster carries is that cluster, not another institution).
  -- DGHS points (dghs_loc, card K2d) are left out of both: every DGHS facility is already counted
  -- once by its name list (dghs), and a facility whose DGHS point lies away from its OpenStreetMap
  -- or NSDI point would otherwise count as a second institution of the same name.
  select c.qid,
         count(distinct c.cl) filter (where c.pt is not null and c.site_ok and c.in_upazila and c.s_name >= 0.6
                                        and c.source_id <> 'dghs_loc') as n_clusters,
         count(*) filter (where c.source_id in ('banbeis', 'dghs') and c.in_upazila and c.s_name >= 0.9) as n_list_same,
         count(*) filter (where c.source_id in ('banbeis', 'dghs') and c.in_upazila and c.s_name >= 0.6 and c.s_name < 0.9
                            and not exists (select 1 from bld.m3_cand c3 where c3.qid = c.qid and c3.pt is not null
                                              and c3.source_id <> 'dghs_loc' and c3.core_norm = c.core_norm)) as n_list_alike
    from c group by c.qid
)
select distinct on (cl.qid) cl.*, u.n_clusters, u.n_list_same, u.n_list_alike,
       greatest(u.n_clusters, 1) + greatest(u.n_list_same - 1, 0) + u.n_list_alike as u,
       count(*) over (partition by cl.qid) as n_in_area
  from cl join uniq u using (qid)
-- (at a tie, a cluster of DGHS's point alone comes last: card K2d's dry run found 34 works whose
-- OpenStreetMap + NSDI pair lost to the same UHC's lone DGHS point 2 km away on the cluster id alone)
 order by cl.qid, cl.s_name desc, cl.type_exact desc, cl.in_union desc, cl.in_upazila desc,
          cl.sources = array['dghs_loc'], cl.cl;

-- the decision and the point. The two-list rule (owner, 23 Dec 2026; card K2): a pin only when two
-- independent lists (etl.m3_point_list: OpenStreetMap, the Survey of Bangladesh's NSDI points,
-- DGHS's facility coordinates since card K2d) each put a fitting institution - a kind the title's fits, a name
-- scoring 0.75 or more, no flag - within 150 m of each other, one of them in the best cluster
-- (`x`, the witnesses). The point is then the witness's own (OpenStreetMap first, then NSDI), never a mean
-- or a centroid. A match from one list alone (two_list false) is no pin, whatever its tier: it
-- becomes a reader item and so the work page's "the title names this place" hint (step 51), the
-- "about here" the ruling asks for. LGED's survey and DeshMap's typed pins are never a list: the
-- survey is a name aid only, and the pins are this database's own placements.
-- Without witnesses the point shown in the samples is the cluster's OpenStreetMap point, else a
-- DeshMap pin, else NSDI's, else DGHS's, else LGED's.
create table bld.m3_judged as
select q.qid, q.eval, q.record_id, q.work_id, q.part, q.n_parts, q.inst_name, q.inst_type, q.core, q.unions, q.upazilas,
       q.truth, q.truth_evidence,
       b.cl, b.s_name, b.type_exact, b.in_union, b.in_upazila, b.dist_out_m, b.village_in_title, b.n_sources, b.sources,
       b.u, b.n_clusters, b.n_list_same, b.n_list_alike, b.n_in_area,
       coalesce(x.feature_id, p.feature_id) as feature_id, coalesce(x.source_id, p.source_id) as point_source,
       coalesce(x.pt, p.pt) as pt, coalesce(x.flags, p.flags) as flags,
       coalesce(x.admin_conflict, p.admin_conflict) as admin_conflict, coalesce(x.kind, p.kind) as feature_kind,
       (q.unions is not null and b.in_union) or (q.unions is null and b.in_upazila) as inside,
       b.n_sources >= 2 or b.village_in_title as corroborated,
       x.feature_id is not null as two_list,
       case when x.feature_id is not null then array[x.list, x.w_list] end as lists,
       x.w_feature_id as witness_id, x.w_source as witness_source, x.w_m as witness_m,
       case
         when b.qid is null then 'no_candidate'
         when p.feature_id is null then 'no_point'
         -- (etl.m3_tier: A, B, C, none, or not_unique - also a weak name that another feature shares)
         else etl.m3_tier(b.s_name, b.type_exact, q.unions is not null, b.in_union, b.in_upazila,
                          coalesce(x.blocked, p.blocked), coalesce(x.admin_conflict, p.admin_conflict),
                          b.u::int, b.n_sources::int, b.village_in_title, q.weak, w.weak_unique) end as tier
  from bld.m3_query q
  left join bld.m3_best b using (qid)
  left join bld.m3_weak w using (qkey)
  left join lateral (
    select c.feature_id, c.source_id, c.pt, c.flags, c.admin_conflict, c.kind,
           c.flags && array['on_place_centre', 'duplicate_point', 'outside_bd', 'large_area', 'generic_name'] as blocked
      from bld.m3_cand c
     where c.qid = q.qid and coalesce(c.cluster_id, etl.stable_id(c.feature_id)) = b.cl and c.pt is not null and c.site_ok
     order by (c.flags && array['on_place_centre', 'duplicate_point', 'outside_bd', 'large_area', 'generic_name']),
              case c.source_id when 'osm' then 1 when 'deshmap_pin' then 2 when 'nsdi' then 3 when 'dghs_loc' then 4 when 'lged_edu' then 5 else 6 end,
              c.s_name desc, c.feature_id
     limit 1) p on true
  left join lateral (
    select c.feature_id, c.source_id, c.pt, c.flags, c.admin_conflict, c.kind, false as blocked,
           etl.m3_point_list(c.source_id, c.ext_ids) as list,
           o.feature_id as w_feature_id, o.source_id as w_source, etl.m3_point_list(o.source_id, o.ext_ids) as w_list,
           round(st_distance(c.pt::geography, o.pt::geography)::numeric) as w_m
      from bld.m3_cand c
      join bld.m3_cand o on o.qid = c.qid and o.feature_id <> c.feature_id and o.pt is not null and o.site_ok and o.in_area
       and o.s_name >= 0.75 and not (o.flags && array['on_place_centre', 'duplicate_point', 'outside_bd', 'large_area', 'generic_name'])
       and etl.m3_point_list(o.source_id, o.ext_ids) is not null
       and etl.m3_point_list(o.source_id, o.ext_ids) <> etl.m3_point_list(c.source_id, c.ext_ids)
       and st_dwithin(c.pt, o.pt, 0.0016) and st_dwithin(c.pt::geography, o.pt::geography, 150)
     where c.qid = q.qid and coalesce(c.cluster_id, etl.stable_id(c.feature_id)) = b.cl and c.pt is not null and c.site_ok and c.in_area
       and c.s_name >= 0.75 and not (c.flags && array['on_place_centre', 'duplicate_point', 'outside_bd', 'large_area', 'generic_name'])
       and etl.m3_point_list(c.source_id, c.ext_ids) is not null
     order by case etl.m3_point_list(c.source_id, c.ext_ids) when 'osm' then 1 when 'nsdi' then 2 else 3 end, c.s_name desc, st_distance(c.pt::geography, o.pt::geography),
              c.feature_id, o.feature_id
     limit 1) x on true;
create index on bld.m3_judged (record_id);

\if :loc_eval
-- the back-test's outcome per work (scripts/loc-eval.ts scores it and records the gates)
create table bld.m3_eval as
select j.qid, j.record_id, j.work_id, j.inst_type, j.inst_name, j.tier, j.point_source, j.feature_id, j.truth_evidence,
       j.s_name, j.u, j.inside, j.corroborated, j.two_list,
       case when j.pt is not null then round(st_distance(j.pt::geography, j.truth::geography)::numeric, 1) end as error_m
  from bld.m3_judged j where j.eval;
\endif

-- production: records whose every institution resolved at tier A or B on two lists, each to its own feature
create table bld.m3_accept as
with prod as (select * from bld.m3_judged where not eval and tier in ('A', 'B') and two_list),
whole as (
  select record_id from prod group by record_id, n_parts
  having count(distinct part) = n_parts and count(distinct cl) = n_parts
)
select p.*, s.licence, s.title as source_title, s.coords_gate,
       f.name_en, f.name_bn, f.kind, f.source_date, f.union_id as f_union, f.upazila_id as f_upazila, f.district_id as f_district
  from prod p
  join whole w using (record_id)
  join gz.feature f on f.feature_id = p.feature_id
  join gz.source s on s.source_id = f.source_id;

-- a feature matched by records naming different institutions or different unions: dropped for all
delete from bld.m3_accept a
 using (select cl from bld.m3_accept group by cl
         having count(distinct public.dm_norm(core)) > 1
             or count(distinct coalesce(array_to_string(unions, ','), array_to_string(upazilas, ','))) > 1) x
 where a.cl = x.cl;

-- a typed pin of the same work: within 150 m it is corroborated and keeps its row; farther, the match goes
insert into bld.loc_conflict
select distinct on (a.record_id, a.feature_id) a.record_id, a.work_id, a.feature_id, rp.record_id,
       round(st_distance(a.pt::geography, rp.geom::geography)::numeric), 'typed_pin_of_same_work_over_500m'
  from bld.m3_accept a
  join pub_next.record ro on ro.work_id = a.work_id
  join bld.record_place rp on rp.record_id = ro.record_id and rp.precision = 1 and geometrytype(rp.geom) = 'POINT'
 where st_distance(a.pt::geography, rp.geom::geography) > 500
 order by a.record_id, a.feature_id, st_distance(a.pt::geography, rp.geom::geography);
update bld.record_place rp set corroborated_by = a.feature_id
  from bld.m3_accept a join pub_next.record ro on ro.work_id = a.work_id
 where rp.record_id = ro.record_id and rp.precision = 1 and geometrytype(rp.geom) = 'POINT'
   and st_dwithin(a.pt::geography, rp.geom::geography, 150)
   and coalesce((select enabled from app.loc_gate where method = case a.tier when 'A' then 'gazetteer_a' else 'gazetteer_b' end), false);
delete from bld.m3_accept a
 where exists (select 1 from pub_next.record ro join bld.record_place rp on rp.record_id = ro.record_id and rp.precision <= 2
                where ro.work_id = a.work_id and rp.method is distinct from 'gazetteer_a' and rp.method is distinct from 'gazetteer_b');
-- coordinates written in the work's own records that a pin check refused (shared_point,
-- point_far_from_named_place …: no P1 row, so the rule above does not see them) still count against
-- the match: farther than 150 m from it and outside the record's upazilas, the match goes (inside
-- them it stays: about 43 strong matches were lost otherwise - L2-fix review); farther than 500 m,
-- it is logged
-- (independent check of L2: "Dumuergasa Jame Mosque [Latitude:25.238546, Longitude:89.472185]"
-- would have been pinned 1,728 m away)
create temp table m3_own_xy as
select distinct a.record_id, a.work_id, a.feature_id, ro.record_id as typed_record_id,
       round(st_distance(a.pt::geography, st_setsrid(st_makepoint(c.lon, c.lat), 4326)::geography)::numeric) as distance_m,
       -- (the typed pair inside the record's own upazilas: then it is logged, not acted on)
       exists (select 1 from pub_next.place pl
                where pl.place_id = any (a.upazilas) and st_contains(pl.geom, st_setsrid(st_makepoint(c.lon, c.lat), 4326))) as inside
  from bld.m3_accept a
  join pub_next.record ro on ro.work_id = a.work_id
  cross join lateral (select x.lat, x.lon, x.in_bd from etl.typed_coords(coalesce(ro.title_en, ro.title_bn)) x
                      union all select y.lat, y.lon, y.in_bd from etl.typed_coords(ro.description) y) c
 where c.in_bd;
insert into bld.loc_conflict
select distinct on (record_id, feature_id) record_id, work_id, feature_id, typed_record_id, distance_m, 'refused_typed_coords_of_same_work_over_500m'
  from m3_own_xy where distance_m > 500 order by record_id, feature_id, distance_m;
delete from bld.m3_accept a using m3_own_xy x
 where x.record_id = a.record_id and x.feature_id = a.feature_id and etl.m3_refused_xy_drops(x.distance_m, x.inside);

-- A point outside the union its own text names is refused: "Nur Sonapur Community Clinic at 1 no
-- Narottampur Union under Kabirhat Upazila", two lists agreeing on a point over 2 km outside
-- Narottampur (refresh of 24-25 Dec 2026: 3 of the 222 matched points whose text names a union,
-- failing two checks). Read as the check "pins more than 2 km from every union their text names,
-- spelled within a letter" reads it (etl/check/reconcile.ts): the word beside "union", against the
-- unions of the point's district and the office's, within a letter or with the same consonant
-- skeleton; a text naming more than two such names is a list of sites and not read. Unlike a
-- warehouse pin (30_place.sql: pin_union_from_text) the point is not moved under the named union
-- when within 2 km: there nothing typed in the record vouches for the point, only the name match.
create temporary table m3_named_out as
with p as (
  select a.record_id, a.work_id, a.feature_id, a.pt, a.f_union, a.f_district, od.office_district_id,
         -- (words glued together split: "MosqueUnion X", "UnionX")
         regexp_replace(regexp_replace(concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location'),
           '([a-z])(Union|UNION)', '\1 \2', 'g'), '\m(Union|UNION)([A-Z])', '\1 \2', 'g') as txt
    from bld.m3_accept a
    join pub_next.record r using (record_id)
    left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
), w as (
  select p.record_id, lower(m[1]) as w1, lower(coalesce(m[2], m[3])) as w2
    from p, regexp_matches(p.txt, '(?:([A-Za-z]+)[\s-]+)?([A-Za-z]{4,})\s+(?:union|U\.?P)\M|\munion\s*[:\-]\s*([A-Za-z]{4,})\M(?!\s*(?:pou|pau|por|mun)\w*)', 'gi') m
   where lower(coalesce(m[2], m[3])) !~ '^(under|this|each|same|that|from|with|different|various|other|parishad|sadar|pourashava|paurashava|municipality|latitude|mosque|graveyard|mondir|madrasha|eidgah|field|bazar|school|road|bari|para|pur|nagar|ganj|char|uttar|dakshin|purba|paschim)$'
), n as (
  select distinct record_id, x.nm from w,
    lateral (values (public.dm_norm(w2)), (case when w1 is not null then public.dm_norm(w1 || ' ' || w2) end)) x(nm)
   where x.nm is not null
), multi as (
  select record_id from n group by record_id having count(*) > 2
), cand as materialized (
  -- (the two districts' unions first: left to the planner, every name met every union alias of
  -- the country through the skeleton function, 8.8M pairs and 4 minutes)
  select p.record_id, p.feature_id, n.nm, u.place_id, a.alias_norm
    from n join p using (record_id)
    join pub_next.place u on u.tier = 'union' and u.status = 'current' and u.district_id in (p.f_district, p.office_district_id)
    join pub_next.place_alias a on a.place_id = u.place_id
   where length(n.nm) >= 4 and n.record_id not in (select record_id from multi)
), m as (
  select distinct a.record_id, a.feature_id, a.place_id
    from cand a
    cross join lateral (select regexp_replace(a.alias_norm, '^(purba|pascim|paschim|utar|uttar|daksin|dakhin|north|south|east|west)\s+|\s+(purba|pascim|paschim|utar|uttar|daksin|dakhin)$', '') as core) c
   where (a.alias_norm = a.nm or (abs(length(a.alias_norm) - length(a.nm)) <= 1 and levenshtein(a.alias_norm, a.nm) <= 1)
          or (length(public.dm_skel(a.nm)) >= 4 and public.dm_skel(a.alias_norm) = public.dm_skel(a.nm))
          or (c.core <> a.alias_norm and length(c.core) >= 4 and abs(length(c.core) - length(a.nm)) <= 1 and levenshtein(c.core, a.nm) <= 1))
)
select p.record_id, p.work_id, p.feature_id,
       round(min(st_distance(p.pt::geography, u.geom::geography)))::numeric as distance_m
  from p join m using (record_id, feature_id) join pub_next.place u on u.place_id = m.place_id
 group by p.record_id, p.work_id, p.feature_id, p.pt, p.f_union
having bool_and(u.geom is not null) and not bool_or(st_intersects(p.pt, u.geom))
   and not coalesce(bool_or(u.place_id = p.f_union), false);
insert into bld.loc_conflict
select record_id, work_id, feature_id, null, distance_m, 'refused_outside_union_text_names' from m3_named_out;
delete from bld.m3_accept a using m3_named_out x where x.record_id = a.record_id and x.feature_id = a.feature_id;
-- (a multi-site record that lost a part above is no longer whole)
delete from bld.m3_accept a where (select count(*) from bld.m3_accept o where o.record_id = a.record_id) <> a.n_parts;

-- a feature matched by more than five works of different years: listed for a person to read
create table bld.m3_busy as
select a.feature_id, count(distinct a.work_id) as works, count(distinct r.fiscal_year) as years
  from bld.m3_accept a join pub_next.record r using (record_id)
 group by a.feature_id having count(distinct a.work_id) > 5 and count(distinct r.fiscal_year) > 1;

-- the rows, while each tier's gate is on (and, for a point from the LGED survey, its own gate)
insert into bld.record_place (record_id, precision, place_id, geom, evidence, confidence, source,
                              differs_from_office, office_district_id, method, feature_id, licence, role, how)
select a.record_id, 1, coalesce(a.f_union, a.f_upazila), a.pt, 'site_gazetteer',
       case a.tier when 'A' then 'high' else 'medium' end, 'gazetteer',
       a.f_district is distinct from od.office_district_id, od.office_district_id,
       case a.tier when 'A' then 'gazetteer_a' else 'gazetteer_b' end, a.feature_id, a.licence, 'site',
       jsonb_strip_nulls(jsonb_build_object(
         'method', 'gazetteer', 'tier', a.tier, 'phrase', a.inst_name, 'part', case when a.n_parts > 1 then a.part end,
         'parts', case when a.n_parts > 1 then a.n_parts end,
         'feature', jsonb_strip_nulls(jsonb_build_object('id', a.feature_id, 'name_en', a.name_en, 'name_bn', a.name_bn, 'kind', a.kind,
                                     'source', a.point_source, 'source_title', a.source_title,
                                     'year', case when a.point_source = 'lged_edu' then extract(year from a.source_date)::int end)),
         'alike_place', (select jsonb_build_object('name_en', pl.name_en, 'name_bn', pl.name_bn, 'tier', pl.tier) from pub_next.place pl
                          where pl.place_id = a.upazilas[1] and cardinality(a.upazilas) = 1),
         'area', jsonb_build_object('place_id', coalesce(a.unions[1], a.upazilas[1]), 'tier', case when a.unions is not null then 'union' else 'upazila' end),
         'n_alike_in_upazila', a.u, 'sources', to_jsonb(a.sources), 'corroborated', a.corroborated,
         -- (the two lists that agree, the other one's source and how far apart they are: the two-list rule)
         'lists', to_jsonb(a.lists), 'second', jsonb_build_object('source', a.witness_source, 'm', a.witness_m),
         'village_in_title', a.village_in_title, 's_name', a.s_name))
  from bld.m3_accept a
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id)
 where coalesce((select enabled from app.loc_gate where method = case a.tier when 'A' then 'gazetteer_a' else 'gazetteer_b' end), false)
   and (a.coords_gate is null or coalesce((select enabled from app.loc_gate where method = a.coords_gate), false))
   -- a multi-site record is placed only when every part's gate is on
   and not exists (select 1 from bld.m3_accept o where o.record_id = a.record_id
                    and (not coalesce((select enabled from app.loc_gate where method = case o.tier when 'A' then 'gazetteer_a' else 'gazetteer_b' end), false)
                         or (o.coords_gate is not null and not coalesce((select enabled from app.loc_gate where method = o.coords_gate), false))));

analyze bld.record_place;

-- =============================================================================================
-- Method 7's items (docs/LOCATE.md "Method 7"; card L4-c, handoff 44): what the rules above could not
-- decide goes to two agent readers. Tier C queries become site items in pub_next.loc_candidate (step
-- 37 reads the readers' answers against them; step 50 keeps only current works and sets the order);
-- with LOC_EVAL=1 the back-test's tier C queries become pub_next.loc_backtest, the same items with
-- the known answer (`truth`), which step 37 never sees. The payload is src/lib/loc/item.ts
-- `PayloadSchema`; etl.loc_hash_candidates sets each item's input_hash.
--   which records  every institution the title names matched at tier C or better, at least one at
--                  C (a record whose parts are all A or B is method 3's), on a work with no pin or
--                  line; one record per work (the one step 50 shows first): the readers are asked
--                  once per work, and the work takes its place from that record
--   candidates     the clusters with a point method 3 scored for the query, in the search area or
--                  in the record's upazilas, at most 8 by name score (the best cluster always): one
--                  feature per cluster, chosen as method 3 chooses its point; its names are the
--                  cluster's (without the back-test work's own pins, as for method 3)
--   places         the unions (P3) and upazilas (P4) the query searched, with their parents
create table bld.m3_item as
with rec as (
  select j.record_id, j.work_id
    from bld.m3_judged j
   where not j.eval
     and j.n_parts <= 5   -- a list of more institutions is a programme, not sites a reader can weigh one by one
   group by j.record_id, j.work_id, j.n_parts
  -- (a part matched at A or B from one list alone is no pin - the two-list rule - so it is asked too)
  having count(distinct j.part) filter (where j.tier in ('A', 'B', 'C')) = j.n_parts
     and bool_or(j.tier = 'C' or (j.tier in ('A', 'B') and not j.two_list))
), one as (
  select distinct on (r.work_id) r.record_id
    from rec r join pub_next.record pr using (record_id)
   where not exists (select 1 from pub_next.record o join bld.record_place rp on rp.record_id = o.record_id
                      where o.work_id = r.work_id and rp.precision <= 2 and rp.method is distinct from 'agent_site')
   order by r.work_id, etl.kind_rank(pr.kind), coalesce(pr.signed_at::timestamptz, pr.published_at) desc nulls last, pr.record_id desc
)
select q.qid, q.eval, q.record_id, q.work_id, q.title, q.part, q.n_parts, q.inst_name, q.inst_type, q.core, q.village, q.union_name,
       q.unions, q.upazilas, q.truth, q.excl_work_id, q.excl_titles, j.cl as best_cl
  from bld.m3_query q join bld.m3_judged j using (qid)
 where (not q.eval and q.record_id in (select record_id from one))
    or (q.eval and j.tier = 'C' and q.n_parts = 1);
create index on bld.m3_item (qid);

-- the parents of each searched place, nearest first (a `coarser` answer may name one)
create table bld.m3_item_anc as
with recursive a (place_id, anc_id, depth) as (
  select p.place_id, p.parent_id, 1
    from pub_next.place p
   where p.parent_id is not null
     and p.place_id in (select unnest(unions) from bld.m3_item union select unnest(upazilas) from bld.m3_item)
  union all
  select a.place_id, p.parent_id, a.depth + 1
    from a join pub_next.place p on p.place_id = a.anc_id
   where p.parent_id is not null and a.depth < 8
)
select place_id, array_agg(anc_id order by depth) as ancestors from a group by place_id;

-- the candidates: one feature per cluster (unflagged first; OpenStreetMap, then DeshMap pins, then
-- NSDI, then DGHS, then LGED's survey: method 3's choice of point), the cluster's best name score
create table bld.m3_item_cand as
with c as (
  select c.qid, coalesce(c.cluster_id, etl.stable_id(c.feature_id)) as cl, c.cluster_id, c.feature_id, c.source_id, c.kind,
         c.type_match, c.s_name, c.in_area, c.in_upazila, c.pt, c.flags,
         c.flags && array['on_place_centre', 'duplicate_point', 'outside_bd', 'large_area', 'generic_name'] as blocked
    from bld.m3_cand c
   where c.qid in (select qid from bld.m3_item) and c.pt is not null and c.site_ok and (c.in_area or c.in_upazila)
), rep as (
  select distinct on (qid, cl) qid, cl, cluster_id, feature_id, source_id, kind, type_match, in_area, pt, flags,
         max(s_name) over (partition by qid, cl) as s_name
    from c
   order by qid, cl, blocked, case source_id when 'osm' then 1 when 'deshmap_pin' then 2 when 'nsdi' then 3 when 'dghs_loc' then 4 when 'lged_edu' then 5 else 6 end,
            s_name desc, feature_id
), ranked as (
  select r.*, row_number() over (partition by r.qid order by r.s_name desc, r.in_area desc, r.type_match = 'exact' desc, r.feature_id) as n
    from rep r
)
select r.* from ranked r join bld.m3_item i using (qid) where r.n <= 8 or r.cl = i.best_cl;
create index on bld.m3_item_cand (qid);

-- a back-test work's own pins and pins of identical titles: never shown, never counted
create table bld.m3_item_own as
select i.qid, f.feature_id
  from bld.m3_item i join gz.feature f on f.source_id = 'deshmap_pin'
 where i.eval and f.upazila_id = any (i.upazilas)
   and ((f.ext_ids ->> 'work_id')::bigint = i.excl_work_id or (f.ext_ids ->> 'title_norm') = any (i.excl_titles));
create index on bld.m3_item_own (qid, feature_id);

-- the other members of the candidates' clusters (their names, their sources)
create table bld.m3_item_member as
select f.cluster_id, f.feature_id, f.source_id, f.names, f.name_en, f.name_bn, f.ext_ids
  from gz.feature f where f.cluster_id in (select cluster_id from bld.m3_item_cand where cluster_id is not null);
create index on bld.m3_item_member (cluster_id);

-- each candidate as the payload shows it (and, for the back-test, its distance from the truth)
create table bld.m3_item_cj as
with kiu as (
  -- features of a fitting kind in the record's unions
  select i.qid, count(distinct coalesce(f.cluster_id::text, f.feature_id)) as n
    from bld.m3_item i
   cross join lateral unnest(i.unions) u (union_id)
    join gz.feature f on f.union_id = u.union_id and f.site_ok and f.pt is not null
    join bld.m3_kind mk on mk.inst_type = i.inst_type and mk.kind = f.kind
   where not exists (select 1 from bld.m3_item_own o where o.qid = i.qid and o.feature_id = f.feature_id)
   group by i.qid
)
select c.qid, c.feature_id,
         jsonb_build_object(
           'feature_id', c.feature_id, 'kind', c.kind,
           'names', (select coalesce(jsonb_agg(n order by n collate "C"), '[]'::jsonb) from (
                       select distinct btrim(n) collate "C" as n
                         from (select f.feature_id, f.names, f.name_en, f.name_bn
                               union all
                               select m.feature_id, m.names, m.name_en, m.name_bn from bld.m3_item_member m where m.cluster_id = c.cluster_id) m
                        cross join lateral unnest(m.names || array[m.name_en, m.name_bn]) n
                        where coalesce(btrim(n), '') <> ''
                          and not exists (select 1 from bld.m3_item_own o where o.qid = c.qid and o.feature_id = m.feature_id)
                        order by n limit 8) x),
           'source', c.source_id, 'source_title', s.title,
           'source_year', extract(year from f.source_date)::int,
           'village', f.village, 'ward', f.ward, 'union', un.name_en, 'upazila', uz.name_en,
           -- metres outside the record's union (0 inside); null when it has none
           'outside_union_m', (select min(round(st_distance(c.pt::geography, p.geom::geography)))::int
                                 from pub_next.place p where p.place_id = any (i.unions) and p.geom is not null),
           'between_m', (select coalesce(jsonb_object_agg(o.feature_id, round(st_distance(c.pt::geography, o.pt::geography))::int), '{}'::jsonb)
                           from bld.m3_item_cand o where o.qid = c.qid and o.feature_id <> c.feature_id),
           -- the other independent sources of the cluster (a point OpenStreetMap took from LGED's
           -- survey is LGED's, as for method 3's corroboration)
           'same_place', (select coalesce(jsonb_agg(distinct s2.title), '[]'::jsonb)
                            from bld.m3_item_member m join gz.source s2 on s2.source_id = m.source_id
                           where m.cluster_id = c.cluster_id
                             and case when m.source_id = 'osm' and coalesce(m.ext_ids ->> 'source', '') ~* 'lged' then 'lged_edu' else m.source_id end
                                 <> case when c.source_id = 'osm' and coalesce(f.ext_ids ->> 'source', '') ~* 'lged' then 'lged_edu' else c.source_id end
                             and not exists (select 1 from bld.m3_item_own o where o.qid = c.qid and o.feature_id = m.feature_id)),
           'flags', to_jsonb(coalesce(c.flags, '{}')),
           'kind_in_union', case when i.unions is not null then coalesce(k.n, 0) end,
           's_name', least(c.s_name, 1), 'type_match', c.type_match, 'site_ok', true, 'inside_area', c.in_area) as j,
         case when i.eval then round(st_distance(c.pt::geography, i.truth::geography))::int end as truth_m
    from bld.m3_item_cand c
    join bld.m3_item i using (qid)
    join gz.feature f using (feature_id)
    join gz.source s on s.source_id = f.source_id
    left join pub_next.place un on un.place_id = f.union_id
    left join pub_next.place uz on uz.place_id = f.upazila_id
    left join kiu k using (qid);
create index on bld.m3_item_cj (qid);

create table bld.m3_item_payload as
with words as (
  -- the award page's and the lot's location words, from every record of the work
  select w.work_id, jsonb_agg(w.t order by w.t collate "C") as words
    from (select distinct r.work_id, left(btrim(t), 300) as t
            from pub_next.record r
           cross join lateral unnest(array[r.detail ->> 'work_location', r.detail -> 'lot' ->> 'location', r.detail ->> 'location_as_printed']) t
           where r.work_id in (select work_id from bld.m3_item) and coalesce(btrim(t), '') <> '') w
   group by w.work_id
)
select i.qid, i.eval, i.record_id, i.part, i.n_parts,
       jsonb_build_object(
         'task', 'site', 'gz_snapshot', etl.m3_item_version(),
         'work', jsonb_build_object('title_en', coalesce(r.title_en, r.title_bn), 'title_bn', r.title_bn, 'description', r.description,
                                    'location_words', coalesce(w.words, '[]'::jsonb), 'office', r.office_name,
                                    'office_address', r.office_address, 'n_named', i.n_parts),
         'phrase', jsonb_build_object('text', i.inst_name, 'inst_type', i.inst_type, 'core', coalesce(i.core, ''),
                                      'village', i.village, 'union', i.union_name, 'ward', ph.ward),
         'part', case when i.n_parts > 1 then jsonb_build_object('n', i.part, 'of', i.n_parts) end,
         'places', (select coalesce(jsonb_agg(jsonb_build_object('place_id', p.place_id, 'tier', p.tier,
                                                                 'name_en', coalesce(p.name_en, p.name_bn, p.place_id), 'name_bn', p.name_bn,
                                                                 'precision', x.prec, 'ancestors', to_jsonb(coalesce(a.ancestors, '{}')))
                                              order by x.prec, p.place_id), '[]'::jsonb)
                      from (select distinct u as place_id, 3 as prec from unnest(i.unions) u
                            union select distinct z, 4 from unnest(i.upazilas) z) x
                      join pub_next.place p using (place_id)
                      left join bld.m3_item_anc a using (place_id)),
         'candidates', (select coalesce(jsonb_agg(c.j order by c.feature_id collate "C"), '[]'::jsonb) from bld.m3_item_cj c where c.qid = i.qid),
         -- look-alikes in the BANBEIS / DGHS lists, which have no position
         'alikes', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'list', x.list) order by x.name collate "C"), '[]'::jsonb)
                      from (select distinct coalesce(f.name_en, f.name_bn) collate "C" as name, f.source_id as list
                              from bld.m3_cand a join gz.feature f using (feature_id)
                             where a.qid = i.qid and a.source_id in ('banbeis', 'dghs') and a.pt is null and a.in_upazila and a.s_name >= 0.6
                               and coalesce(f.name_en, f.name_bn) is not null
                             order by name, list limit 6) x)
       ) as payload,
       case when i.eval then (select jsonb_build_object('m', jsonb_object_agg(c.feature_id, c.truth_m)) from bld.m3_item_cj c where c.qid = i.qid) end as truth
  from bld.m3_item i
  join pub_next.record r using (record_id)
  left join words w on w.work_id = i.work_id
  left join bld.m3_phrase ph on ph.title = i.title and ph.seq = i.part
 where exists (select 1 from bld.m3_item_cj c where c.qid = i.qid);
-- (the count below reads it once per item: without the index each read scanned the whole table,
-- 230 s on 25 Dec 2026; card R2)
create index on bld.m3_item_payload (record_id);
analyze bld.m3_item_payload;

-- the candidates' table: its shape is 37_loc_agent.sql's
drop table if exists pub_next.loc_candidate;
create table pub_next.loc_candidate (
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
-- (priority and work_id are set by step 50, which knows the works' stages)
insert into pub_next.loc_candidate (record_id, task, part, n_parts, priority, payload)
select record_id, 'site', case when n_parts > 1 then part else 0 end, n_parts, 9000000, payload
  from bld.m3_item_payload p
 where not eval
   -- a multi-site work is asked whole or not at all
   and (select count(*) from bld.m3_item_payload o where o.record_id = p.record_id and not o.eval) = p.n_parts;
select etl.loc_hash_candidates('pub_next.loc_candidate') as site_items_hashed;

\if :loc_eval
-- the back-test: the same items for works with a typed pin of their own, asked as if they had none;
-- truth.m is each candidate's distance in whole metres from that pin (no coordinate leaves the
-- database). The order is a fixed draw, so `pnpm loc:export --limit` takes a sample.
drop table if exists pub_next.loc_backtest;
create table pub_next.loc_backtest (like pub_next.loc_candidate including all);
alter table pub_next.loc_backtest add column truth jsonb not null;
insert into pub_next.loc_backtest (record_id, work_id, task, part, n_parts, priority, payload, truth)
select record_id, record_id, 'site', 0, 1, row_number() over (order by md5('dm-loc-backtest:' || record_id), record_id), payload, truth
  from bld.m3_item_payload where eval;
select etl.loc_hash_candidates('pub_next.loc_backtest') as backtest_items_hashed;
\endif

\echo step 36 location engine: method 3, named institutions (rows added only while the gates are on)
select eval, tier, point_source, count(*) as queries, count(distinct record_id) as records
  from bld.m3_judged group by 1, 2, 3 order by 1, 2, 3;
select tier, point_source, count(*) as accepted_parts, count(distinct record_id) as records, count(distinct work_id) as works
  from bld.m3_accept group by 1, 2 order by 1, 2;
select (select count(*) from bld.loc_conflict) as conflicts_over_500m, (select count(*) from bld.m3_busy) as busy_features,
       (select count(*) from bld.record_place where method in ('gazetteer_a', 'gazetteer_b')) as rows_added;
\echo step 36 method 7 items: site items of works without a pin (step 50 keeps the current ones), back-test items
select eval, count(*) as items, count(distinct record_id) as records, round(avg(jsonb_array_length(payload -> 'candidates')), 2) as candidates_per_item
  from bld.m3_item_payload group by 1 order by 1;
\endif

-- The back-test items stay from the build that made them (LOC_EVAL=1) until the next such build:
-- readers answer them once, and their hashes move only when what they show changes.
select to_regclass('pub_next.loc_backtest') is null and to_regclass('pub.loc_backtest') is not null as loc_backtest_carry \gset
\if :loc_backtest_carry
create table pub_next.loc_backtest (like pub.loc_backtest including all);
insert into pub_next.loc_backtest select * from pub.loc_backtest;
select etl.loc_hash_candidates('pub_next.loc_backtest') as backtest_items_rehashed, (select count(*) from pub_next.loc_backtest) as backtest_items_kept;
\endif
