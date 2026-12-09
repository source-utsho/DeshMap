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
