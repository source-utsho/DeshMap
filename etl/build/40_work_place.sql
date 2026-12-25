-- Step 40: the places (bld.work_place; it becomes pub_next.work_place in step 50 with the work's
-- stage for the feed indexes) - the places of each work: the union of its records' places
-- (warehouse rows, sharpened rows, portal and project rows). Per work:
--   * the same place (same pin, same road, same area) given by several records is one row, with
--     the best confidence;
--   * a coarser row is dropped when it only repeats a finer row's ancestor (the upazila of a
--     pinned union, the district of a named upazila, the upazila of a named pourashava);
--   * "not placed" (P6) is kept only for a work with no place at all;
--   * a Sadar upazila read from a district tag is dropped beside a place in another upazila.
-- union_id holds the union or the pourashava (the tier below the upazila).

drop table if exists bld.work_rows;
\timing on

create table bld.work_rows as
select r.work_id, rp.record_id, rp.precision, rp.place_id, up.district_id, up.upazila_id, up.union_id,
       rp.geom, rp.road_code, rp.evidence, rp.confidence, rp.source, rp.differs_from_office,
       rp.office_district_id,
       case when rp.precision = 1 then st_astext(rp.geom)
            -- (an RHD package or km stretch, method 6, is its own line: two stretches of one road
            -- in one place are two rows, and a package of several roads has no road_code)
            when rp.precision = 2 then 'road:' || coalesce(rp.road_code, '') || ':' || coalesce(rp.place_id, '')
                                       || coalesce(':' || coalesce(rp.feature_id, rp.stretch_m::text), '')
            else coalesce(rp.place_id, '') end as same_key,
       -- round 2 (docs/LOCATE.md "What is stored and shown"); after same_key, so the rows the
       -- steps below insert by position leave them empty
       rp.method, rp.feature_id, rp.licence, rp.role, rp.stretch_m, rp.how, rp.corroborated_by
  from bld.record_place rp
  join pub_next.record r using (record_id)
  left join bld.place_up up on up.place_id = rp.place_id;

-- one row per work and place
create table bld.work_rows1 as
select distinct on (work_id, precision, same_key) *
  from bld.work_rows
 order by work_id, precision, same_key,
          case confidence when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end,
          case source when 'warehouse' then 1 when 'portal' then 2 when 'award_text' then 3 when 'lot_text' then 4
                      when 'title_gps' then 5 when 'title_text' then 6 else 7 end,
          -- (two P6 rows of one record: the place read only from a road's name first, so the
          -- fallback below to the office's district is not left to chance - it was, until 10 Dec 2026)
          (evidence = 'place_name_only_in_road_name') desc,
          record_id;
create index on bld.work_rows1 (work_id);
drop table bld.work_rows;

-- A work whose only place was read from a road's name (review round 4; 30_place.sql,
-- place_name_only_in_road_name) stands in its office's district: a road division lets work on
-- the stretch of the highway in its own district ("… Teknaf National Highway (N-1) Ch. 39+267 to
-- 61+267 under Road Division, Cumilla" is somewhere in Cumilla district, not in Teknaf).
insert into bld.work_rows1
select distinct on (c.work_id) c.work_id, c.record_id, 5, c.office_district_id, c.office_district_id, null, null,
       null, null, 'office_district_road_name', 'low', 'warehouse', false, c.office_district_id, c.office_district_id
  from bld.work_rows1 c
  join pub_next.place d on d.place_id = c.office_district_id and d.tier = 'district'
 where c.evidence = 'place_name_only_in_road_name'
   and not exists (select 1 from bld.work_rows1 f where f.work_id = c.work_id and f.precision < 6)
 order by c.work_id, c.record_id;

-- The road division in the title beats the zone's or circle's own district (card PM2, 25 Dec 2026). A
-- Roads and Highways zone lets works in all districts of its area, and the rows above put them in the
-- district where its office stands: by the fallback just made, by the first end of a road's name, by
-- the zone's own name ("under Sarak Zone, Khulna"). Where the title names the division ("under
-- Naogaon Road Division") the work is in that division's district (P5, evidence
-- office_division_in_title), and these rows of the zone's or circle's records go:
--   * a district or upazila that is only the office's (office_...), outside the divisions' districts;
--   * a place in the office's district whose name the text gives only as a part of a road's name
--     (step 30 tests this outside the office's district only), outside the divisions' districts.
-- A work of such an office with no place at all takes the division's district too. A work with a
-- pin, a line or a union is left as it is, and so is one whose rows all come from its own text.
drop table if exists bld.wide_office_row;
create table bld.wide_office_row as
with office as (
  -- (each office once: its name and organisation decide)
  select r.record_id, r.work_id, r.title_en,
         concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots',
                   r.detail ->> 'package_name', r.detail ->> 'contract_description', r.detail ->> 'ref_title',
                   r.detail ->> 'work_location') as txt
    from pub_next.record r
   where r.organization ~* 'roads?\s*(&|and)\s*highways' and r.office_name ~* '\m(zone|circle)\M'
     and etl.office_area_kind(r.office_name, r.organization) in ('zone', 'circle')
), names as (
  select array_agg(name) as names
    from (select a.alias_norm as name from pub_next.place_alias a
           where a.tier = 'district' and length(a.alias_norm) >= 3 and coalesce(a.source, '') <> 'acronym'
           group by 1 having count(distinct a.place_id) = 1) n
), division as (
  -- (by work: the contract's title may be cut short of the words the plan's title has)
  select o.work_id, array_agg(distinct a.place_id) as districts
    from office o cross join names
    cross join lateral unnest(etl.named_office_divisions(o.title_en, names.names)) d(name)
    join pub_next.place_alias a on a.alias_norm = d.name and a.tier = 'district' and coalesce(a.source, '') <> 'acronym'
   where o.title_en ~* 'divi' or o.title_en ~ 'বিভাগ'
   group by o.work_id
)
select c.work_id, c.record_id, c.precision, c.same_key, c.place_id, c.district_id, c.office_district_id, c.differs_from_office,
       dv.districts,
       c.evidence in ('office_territory', 'office_territory_district', 'office_upazila', 'office_thana',
                      'office_district_in_text', 'office_district_road_name') as of_office,
       case when c.evidence in ('upazila_in_text', 'lot_location', 'office_district_in_text', 'text_upazila', 'lot_district')
              and c.district_id = c.office_district_id
            then etl.only_in_road_name(o.txt, (select array_agg(a.alias_norm) from pub_next.place_alias a
                                                where a.place_id = c.place_id and coalesce(a.source, '') <> 'acronym'
                                                  and length(a.alias_norm) >= 3))
            else false end as road_only
  from bld.work_rows1 c
  join office o using (record_id)
  left join division dv on dv.work_id = c.work_id
 where c.precision in (4, 5, 6)
   and not exists (select 1 from bld.work_rows1 f where f.work_id = c.work_id and f.precision <= 3);
create index on bld.wide_office_row (work_id);

-- the works whose title names a division: the rows that go, or (row null) no place at all until now
drop table if exists bld.office_division, bld.office_division_work;
create table bld.office_division as
with d as (
  select w.work_id, array_agg(distinct x) as districts from bld.wide_office_row w, unnest(w.districts) x group by w.work_id
)
select w.work_id, w.precision, w.same_key, d.districts
  from bld.wide_office_row w join d using (work_id)
 where w.precision < 6 and not (w.district_id = any (d.districts)) and (w.of_office or w.road_only);
create table bld.office_division_work as
select w.work_id, min(w.record_id) as record_id, min(w.office_district_id) as office_district_id, array_agg(distinct x) as districts
  from bld.wide_office_row w, unnest(w.districts) x
 where exists (select 1 from bld.office_division o where o.work_id = w.work_id)
    or not exists (select 1 from bld.work_rows1 r where r.work_id = w.work_id and r.precision < 6)
 group by w.work_id;

delete from bld.work_rows1 c using bld.office_division o
 where c.work_id = o.work_id and c.precision = o.precision and c.same_key = o.same_key;

-- An upazila (or district) of the division's district that step 30 refused, because the text names it only in a road's
-- name outside the zone's own district, was read right: the title's division confirms its district.
insert into bld.work_rows1
select distinct on (o.work_id, up.place_id) o.work_id, u.rid, case when up.tier = 'district' then 5 else 4 end, up.place_id,
       up.district_id, up.upazila_id, up.union_id, null, null, 'road_name_in_division', 'low', 'warehouse',
       up.district_id is distinct from o.office_district_id, o.office_district_id, up.place_id
  from bld.office_division_work o
  join pub_next.record r on r.work_id = o.work_id
  join bld.wl_text_unconfirmed u on u.rid = r.record_id
  join bld.wl_unnamed n on n.in_road_name and n.kind = u.kind and n.record_id = u.record_id and n.place_seq = u.place_seq
  join bld.place_cur pc on pc.place_id = u.place_id
  join bld.place_up up on up.place_id = pc.cur_id and up.district_id = any (o.districts)
 where not exists (select 1 from bld.work_rows1 e where e.work_id = o.work_id and up.place_id in (e.place_id, e.upazila_id))
 order by o.work_id, up.place_id, u.rid;

insert into bld.work_rows1
select o.work_id, o.record_id, 5, x, x, null, null,
       null, null, 'office_division_in_title', 'medium', 'warehouse', x is distinct from o.office_district_id, o.office_district_id, x
  from bld.office_division_work o, unnest(o.districts) x
 where not exists (select 1 from bld.work_rows1 e where e.work_id = o.work_id and e.district_id = x and e.precision < 6);

-- drop rows that only repeat a finer row's ancestor, and P6 rows of placed works
delete from bld.work_rows1 c
 where (c.precision = 6 and exists (select 1 from bld.work_rows1 f where f.work_id = c.work_id and f.precision < 6))
    or (c.precision between 3 and 5 and exists (
          select 1 from bld.work_rows1 f
           where f.work_id = c.work_id and f.same_key <> c.same_key
             and (f.precision < c.precision or (f.precision = c.precision and f.place_id <> c.place_id))
             and c.place_id in (f.place_id, f.district_id, f.upazila_id, f.union_id)));

-- A district with two Sadar upazilas (review round 7, 10 Dec 2026): Cumilla has Adarsha Sadar and
-- Sadar Dakkhin, and the warehouse reads "Sadar Dakkhin", "Sadar South", "Sadar Daksin" as the
-- district's Sadar (306 works, Tk 185 crore, in Adarsha Sadar; U-83's page read "16th of 16").
-- A Sadar row whose text names the other Sadar ("Sadar" with its direction word, either order;
-- "Sadar D…" cut short) is that upazila's; the first Sadar stays only when the text also names it
-- by its own word ("Adarsha Sadar", "আদর্শ সদর"). The direction words are the dm_norm spellings
-- (dakkhin, dakshin, dokkhin, daksin, dakin -> dakhin, daksin, dokhin, dakin; দক্ষিণ -> দক্ষিন).
drop table if exists bld.other_sadar;
create table bld.other_sadar as
with pair as (
  select s1.place_id as sadar_id, s2.place_id as other_id, s1.district_id,
         -- the first Sadar's own word: "Adarsha" of "Cumilla Adarsha Sadar"
         public.dm_norm(btrim(regexp_replace(regexp_replace(s1.name_en, '\msadar\M.*$', '', 'i'), '^\S+\s*', ''))) as own_word
    from pub_next.place s1
    join pub_next.place s2 on s2.district_id = s1.district_id and s2.tier = 'upazila' and s2.status = 'current'
                          and s2.place_id <> s1.place_id
                          and s2.name_en ~* '\msadar\s+(dakkhin|dakshin|south)$'
   where s1.tier = 'upazila' and s1.status = 'current' and s1.name_en ~* '\msadar$'
), hit as (
  select c.work_id, c.record_id, c.same_key, c.precision, c.differs_from_office, c.office_district_id, pr.other_id, pr.own_word,
         ' ' || public.dm_norm(concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                   r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots')) || ' ' as nt
    from bld.work_rows1 c
    join pair pr on pr.sadar_id = c.place_id
    join pub_next.record r on r.record_id = c.record_id
   where c.precision = 4
     and c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location', 'office_upazila', 'office_territory')
)
select h.work_id, h.record_id, h.same_key, h.differs_from_office, h.office_district_id, h.other_id,
       -- the first Sadar named too, by its own word next to "Sadar"
       h.own_word <> '' and h.nt ~ (' (' || h.own_word || '|' || public.dm_norm('আদর্শ') || ') (sadar|' || public.dm_norm('সদর') || ') ') as keep_first
  from hit h
 where h.nt ~ ('(sadar|' || public.dm_norm('সদর') || ')[ -]*(d[ao]k(hin|sin|in)|south|' || public.dm_norm('দক্ষিণ') || ')( |$|upajila)')
    or h.nt ~ (' (d[ao]k(hin|sin|in)|south|' || public.dm_norm('দক্ষিণ') || ') (sadar|' || public.dm_norm('সদর') || ') ')
    or h.nt ~ 'sadar d( |$)';
create index on bld.other_sadar (work_id);

insert into bld.work_rows1
select distinct on (o.work_id) o.work_id, o.record_id, 4, o.other_id, up.district_id, up.upazila_id, up.union_id,
       null, null, 'named_other_sadar', 'medium', 'warehouse', o.differs_from_office, o.office_district_id, o.other_id
  from bld.other_sadar o
  join bld.place_up up on up.place_id = o.other_id
 -- not beside a row already in that upazila (a union of it, or the upazila itself)
 where not exists (select 1 from bld.work_rows1 x where x.work_id = o.work_id and (x.place_id = o.other_id or x.upazila_id = o.other_id))
 order by o.work_id, o.record_id;
delete from bld.work_rows1 c using bld.other_sadar o
 where c.work_id = o.work_id and c.same_key = o.same_key and not o.keep_first;

-- A facility named after another upazila (review round 7): "Karnaphuli Water Treatment Plant,
-- Pomra, Rangunia", "Karnaphuli Hydro Power Station, Kaptai", "Karnaphuli river" put works in
-- Karnaphuli Upazila (headlines "Rangunia and 1 other upazila"). An upazila read from the text
-- whose every mention is followed by a facility's word:
--   * beside another place at upazila precision or finer, in an upazila whose name the text gives
--     ("… Plant, Pomra, Rangunia"), is dropped;
--   * as the work's only place, gives way to the one other upazila the text names, when that
--     name belongs to one upazila only ("… Power Station, Kaptai");
--   * else stays (not "Kaptai Hydro Power Station" beside its office's Rangamati Sadar).
-- (Not "bridge", "power" or "gas field": "Nandail Bridge", "Haluaghat power supply", Begumganj
-- Gas Field are in their upazila.)
drop table if exists bld.facility_only;
create table bld.facility_only as
with words as (
  select '(' || string_agg(public.dm_norm(w), '|') || ')' as fac
    from unnest(array['water treatment', 'w t p', 'wtp', 'paper mill', 'paper mills', 'river', 'nodi', 'nadi', 'tunnel',
                      'fertilizer', 'fertiliser', 'hydro', 'epz', 'নদী']) w
), cand as (
  select c.work_id, c.same_key, c.place_id, c.record_id, c.differs_from_office, c.office_district_id,
         ' ' || public.dm_norm(concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                   r.detail ->> 'lot', r.detail ->> 'lots')) || ' ' as nt,
         public.dm_norm(p.name_en) as nm
    from bld.work_rows1 c
    join pub_next.place p on p.place_id = c.place_id and p.tier = 'upazila'
    join pub_next.record r on r.record_id = c.record_id
   where c.precision = 4 and c.evidence in ('upazila_in_text', 'lot_location', 'text_upazila', 'named_upazila')
)
select cand.*, words.fac
  from cand cross join words
 where length(cand.nm) >= 4
   and cand.nt ~ (' ' || cand.nm || ' ' || words.fac || ' ')
   -- no mention of the name that is not a facility's
   and cand.nt !~ (' ' || cand.nm || ' (?!' || words.fac || ' )');

drop table if exists bld.facility_named;
create table bld.facility_named as
select distinct f.work_id, f.same_key, null::text as instead, f.record_id, f.differs_from_office, f.office_district_id
  from bld.facility_only f
 where exists (select 1 from bld.work_rows1 o join pub_next.place u on u.place_id = o.upazila_id
                where o.work_id = f.work_id and o.precision <= 4 and o.upazila_id <> f.place_id
                  and length(public.dm_norm(u.name_en)) >= 4
                  and f.nt ~ (' ' || public.dm_norm(u.name_en) || ' ')
                  and f.nt !~ (' ' || public.dm_norm(u.name_en) || ' ' || f.fac || ' '));
insert into bld.facility_named
select f.work_id, f.same_key, min(u.place_id), f.record_id, f.differs_from_office, f.office_district_id
  from bld.facility_only f
  join (select place_id, public.dm_norm(name_en) as nm from pub_next.place p
         where tier = 'upazila' and status = 'current' and length(public.dm_norm(name_en)) >= 5
           and (select count(*) from pub_next.place q where q.tier = 'upazila' and public.dm_norm(q.name_en) = public.dm_norm(p.name_en)) = 1) u
    on u.place_id <> f.place_id and f.nt ~ (' ' || u.nm || ' ') and f.nt !~ (' ' || u.nm || ' ' || f.fac || ' ')
 where not exists (select 1 from bld.facility_named x where x.work_id = f.work_id)
   and not exists (select 1 from bld.work_rows1 o where o.work_id = f.work_id and o.precision < 6 and o.same_key <> f.same_key)
 group by f.work_id, f.same_key, f.record_id, f.differs_from_office, f.office_district_id
having count(distinct u.place_id) = 1;
delete from bld.work_rows1 c using bld.facility_named f where c.work_id = f.work_id and c.same_key = f.same_key;
insert into bld.work_rows1
select distinct on (f.work_id) f.work_id, f.record_id, 4, f.instead, up.district_id, up.upazila_id, up.union_id,
       null, null, 'named_upazila_not_facility', 'medium', 'warehouse', f.differs_from_office, f.office_district_id, f.instead
  from bld.facility_named f
  join bld.place_up up on up.place_id = f.instead
 where f.instead is not null
 order by f.work_id;

-- A district's name read as its Sadar upazila (review round 1, 9 Dec 2026): the warehouse reads a
-- trailing district tag ("[Sharankhola] [Bagerhat]", "Sarail Brahmanbaria") as the Sadar
-- upazila, so the work also stood "somewhere in Bagerhat Sadar" beside its real place in another
-- upazila of that district (Brahmanbaria Sadar: 296 of its 2,727 works). A Sadar upazila read
-- from the text is dropped when the text never says Sadar and the work has a place at upazila
-- precision or finer in another upazila of the same district.
delete from bld.work_rows1 c
 using pub_next.place p, pub_next.record r
 where p.place_id = c.place_id and r.record_id = c.record_id
   and c.precision = 4 and p.tier = 'upazila' and p.name_en ~* '\msadar$'
   and c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location')
   and concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                 r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots') !~* '(sadar|sador|sodor|shadar|সদর)'
   and exists (select 1 from bld.work_rows1 f
                where f.work_id = c.work_id and f.precision <= 4 and f.district_id = c.district_id
                  and f.upazila_id is not null and f.upazila_id <> c.place_id);

-- The same district tag read as the Sadar upazila is also the work's ONLY place when nothing
-- else was read (review round 6: "… under Dupchachia Upazila, Bogura District" stood in Bogura
-- Sadar; 333 works, Tk 230 crore, whose title names another upazila or pourashava of the
-- district; Chowmuhani Pourashava's 580 works, a fifth of Noakhali Sadar's page, lie in Begumganj).
-- When the text never says Sadar:
--   * a text that names "X Upazila" / "X Pourashava" (Paurashava, Municipality, উপজেলা, পৌরসভা)
--     for another upazila or pourashava X of the district puts the work there instead (P4);
--   * a pourashava's office not in the place list (Chowmuhani), whose own published thana is
--     another upazila of the district, puts its works in that upazila (P4) - unless the
--     pourashava's name is the district's or the Sadar's own (Feni Pourashava's office prints
--     thana Sonagazi, but Feni town is in Feni Sadar).
drop table if exists bld.sadar_only;
create table bld.sadar_only as
select c.work_id, c.record_id, c.place_id as sadar_id, c.district_id, c.same_key, r.office_id,
       c.differs_from_office, c.office_district_id,
       ' ' || public.dm_norm(concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                 r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots')) || ' ' as nt
  from bld.work_rows1 c
  join pub_next.place p on p.place_id = c.place_id
  join pub_next.record r on r.record_id = c.record_id
 where c.precision = 4 and p.tier = 'upazila' and p.name_en ~* '\msadar$'
   and c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location', 'office_upazila')
   and concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                 r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots') !~* '(sadar|sador|sodor|shadar|সদর)';
create index on bld.sadar_only (work_id);

drop table if exists bld.sadar_named;
create table bld.sadar_named as
with hit as (
  select s.work_id, s.record_id, s.same_key, s.differs_from_office, s.office_district_id, pl.place_id, pl.tier, pl.parent_id, m[1] as word
    from bld.sadar_only s
    join pub_next.place pl on pl.district_id = s.district_id and pl.tier in ('upazila', 'pourashava') and pl.status = 'current'
    join pub_next.place_alias a on a.place_id = pl.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 4
    -- (dm_norm spellings: upajila, upojila; pourasaba, paurasaba, pourosova, pourasova …)
    cross join lateral regexp_match(s.nt, ' ' || a.alias_norm || ' (upajila|upojila|upozila|p[ao]u?r[ao]s[ao][bv]a|municipaliti|'
                                          || public.dm_norm('উপজেলা') || '|' || public.dm_norm('পৌরসভা') || ') ') m
   where m is not null
     and case when pl.tier = 'upazila' then pl.place_id else pl.parent_id end is distinct from s.sadar_id
)
-- "Borhanuddin Pourashava" is the pourashava, "Borhanuddin Upazila" the upazila; a pourashava
-- word with no pourashava of that name is its upazila
select distinct h.work_id, h.record_id, h.same_key, h.differs_from_office, h.office_district_id, h.place_id,
       'named_upazila_not_sadar'::text as evidence
  from hit h
 where (h.word ~ '^(upajila|upojila|upozila)$|^উপ') = (h.tier = 'upazila')
    or (h.tier = 'upazila' and not exists (select 1 from hit h2 where h2.work_id = h.work_id and h2.word = h.word
                                                                  and h2.tier = 'pourashava' and h2.parent_id = h.place_id));

insert into bld.sadar_named
select distinct s.work_id, s.record_id, s.same_key, s.differs_from_office, s.office_district_id, pl.place_id, 'office_thana'
  from bld.sadar_only s
  join (select r.office_id, mode() within group (order by r.detail ->> 'office_thana') as thana
          from pub_next.record r
         where r.kind = 'tender' and r.office_id in (select office_id from bld.sadar_only)
           and coalesce(r.detail ->> 'office_thana', '') <> ''
         group by r.office_id) ot on ot.office_id = s.office_id
  -- the pourashava's name in the office's ("Office of the Chawmohani Pourashava, Noakhali")
  join (select r.office_id,
               (regexp_match(public.dm_norm(min(r.office_name)), '(\S+) (?:pourasaba|paurasaba|pourosoba|paurosoba|municipaliti|'
                                                                  || public.dm_norm('পৌরসভা') || ')'))[1] as town
          from pub_next.record r where r.office_id in (select office_id from bld.sadar_only) group by r.office_id) o on o.office_id = s.office_id
  join pub_next.place_alias a on a.alias_norm = public.dm_norm(ot.thana) and a.tier = 'upazila'
  join pub_next.place pl on pl.place_id = a.place_id and pl.district_id = s.district_id and pl.place_id <> s.sadar_id
 where not exists (select 1 from bld.sadar_named x where x.work_id = s.work_id)
   and o.town is not null
   and not exists (select 1 from pub_next.place_alias ta join pub_next.place tp on tp.place_id = ta.place_id
                    where ta.alias_norm = o.town
                      and (tp.place_id in (s.district_id, s.sadar_id) or tp.parent_id = s.sadar_id));

delete from bld.work_rows1 c using (select distinct work_id, same_key from bld.sadar_named) n
 where c.work_id = n.work_id and c.same_key = n.same_key;
insert into bld.work_rows1
select distinct on (n.work_id, n.place_id) n.work_id, n.record_id, 4, n.place_id, up.district_id, up.upazila_id, up.union_id,
       null, null, n.evidence, 'medium', 'warehouse', n.differs_from_office, n.office_district_id, n.place_id
  from bld.sadar_named n
  join bld.place_up up on up.place_id = n.place_id
 where not exists (select 1 from bld.work_rows1 x where x.work_id = n.work_id and x.same_key = n.place_id)
 order by n.work_id, n.place_id, n.evidence;

drop table if exists bld.work_place;
create table bld.work_place as
select work_id,
       row_number() over (partition by work_id
                          order by precision,
                                   case confidence when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end,
                                   source, same_key)::smallint as seq,
       precision::smallint as precision, place_id, district_id, upazila_id, union_id,
       geom, road_code, evidence, confidence, source, differs_from_office, office_district_id,
       record_id, method, feature_id, licence, role, stretch_m, how, corroborated_by
  from bld.work_rows1;
drop table bld.work_rows1;

alter table bld.work_place add primary key (work_id, seq);
analyze bld.work_place;

-- each record's own places (before records are merged into works): the app can say which
-- record gave which place, and the checks compare every record's own precision with the
-- warehouse's (a work's best place would hide a record that lost its own).
drop table if exists pub_next.record_place;
create table pub_next.record_place as
select record_id, precision, place_id, source, evidence, method, feature_id, licence, role, stretch_m, how, corroborated_by
  from bld.record_place;
create index record_place_record on pub_next.record_place (record_id);
analyze pub_next.record_place;

\echo step 40 work_place
select precision, count(*) as rows, count(distinct work_id) as works, count(geom) as with_geom,
       count(*) filter (where source = 'award_text') as from_award_text,
       count(*) filter (where source = 'lot_text') as from_lot_text,
       count(*) filter (where source = 'portal') as from_portal,
       count(*) filter (where method is not null) as from_location_engine
  from bld.work_place group by precision order by precision;
