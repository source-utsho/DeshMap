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
            when rp.precision = 2 then 'road:' || rp.road_code || ':' || coalesce(rp.place_id, '')
            else coalesce(rp.place_id, '') end as same_key
  from bld.record_place rp
  join pub_next.record r using (record_id)
  left join bld.place_up up on up.place_id = rp.place_id;

-- one row per work and place
create table bld.work_rows1 as
select distinct on (work_id, precision, same_key) *
  from bld.work_rows
 order by work_id, precision, same_key,
          case confidence when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end,
          case source when 'warehouse' then 1 when 'portal' then 2 when 'award_text' then 3 when 'lot_text' then 4 else 5 end,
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

-- drop rows that only repeat a finer row's ancestor, and P6 rows of placed works
delete from bld.work_rows1 c
 where (c.precision = 6 and exists (select 1 from bld.work_rows1 f where f.work_id = c.work_id and f.precision < 6))
    or (c.precision between 3 and 5 and exists (
          select 1 from bld.work_rows1 f
           where f.work_id = c.work_id and f.same_key <> c.same_key
             and (f.precision < c.precision or (f.precision = c.precision and f.place_id <> c.place_id))
             and c.place_id in (f.place_id, f.district_id, f.upazila_id, f.union_id)));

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
       record_id
  from bld.work_rows1;
drop table bld.work_rows1;

alter table bld.work_place add primary key (work_id, seq);
analyze bld.work_place;

-- each record's own places (before records are merged into works): the app can say which
-- record gave which place, and the checks compare every record's own precision with the
-- warehouse's (a work's best place would hide a record that lost its own).
drop table if exists pub_next.record_place;
create table pub_next.record_place as
select record_id, precision, place_id, source, evidence from bld.record_place;
create index record_place_record on pub_next.record_place (record_id);
analyze pub_next.record_place;

\echo step 40 work_place
select precision, count(*) as rows, count(distinct work_id) as works, count(geom) as with_geom,
       count(*) filter (where source = 'award_text') as from_award_text,
       count(*) filter (where source = 'lot_text') as from_lot_text,
       count(*) filter (where source = 'portal') as from_portal
  from bld.work_place group by precision order by precision;
