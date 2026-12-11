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

drop table if exists bld.road_prefix, bld.road_cite, bld.road_cite_judged;
delete from bld.record_place where method = 'road_cited';
\timing on

create table bld.road_prefix as
select left(r.road_code, 5) as prefix, coalesce(pc.cur_id, r.upazila_id) as upazila_id, up.district_id,
       count(*) as n_roads,
       count(*)::numeric / sum(count(*)) over (partition by left(r.road_code, 5)) as share
  from pub_next.road r
  left join bld.place_cur pc on pc.place_id = r.upazila_id
  left join bld.place_up up on up.place_id = coalesce(pc.cur_id, r.upazila_id)
 where r.upazila_id is not null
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
       d.in_map, d.road_name, d.road_type, d.length_m, d.geom,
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
   and coalesce((select enabled from app.loc_gate where method = 'road_cited'), false)
 order by j.record_id, j.prefix_upazila, j.seq;

analyze bld.record_place;

\echo step 36 location engine: method 1, road IDs cited in titles (rows added only while the gate is on)
select status, count(*) as citations, count(distinct record_id) as records, count(distinct road_code) as codes
  from bld.road_cite_judged group by 1 order by 2 desc;
select evidence, precision, count(*) as rows, count(distinct record_id) as records
  from bld.record_place where method = 'road_cited' group by 1, 2 order by 1, 2;
