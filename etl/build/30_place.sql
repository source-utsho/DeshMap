-- Step 30: where each record's work is, before sharpening: bld.record_place, one row per record
-- and place, with honest precision (docs/DATA.md §5):
--   P1  typed GPS point (work_location precision 'point': gps_confirmed / gps_only; and coordinates
--       typed in the record's text that the warehouse did not read, evidence gps_text, source
--       title_gps: docs/LOCATE.md method 0, only while its gate is on)
--   P2  LGED road code found in the road map (precision 'road', road_in_map)
--   P3  union (precision 'union'); a pin's union by point-in-outline
--   P4  upazila, city corporation (precision 'upazila' / 'city_corporation'), pourashava
--   P5  district
--   P6  not placed ('not_stated', 'national', 'project_wider_area': a project naming only a region)
-- Portal works are placed by the portal they were listed on (a union portal lists that union's
-- works); ADP projects by the places their title names, else their district field (review round
-- 8). Every row carries its place and every ancestor
-- id up to the district (union_id holds a union or a pourashava, the tier below the upazila).

drop view if exists bld.wl;
drop table if exists bld.title_gps;
drop table if exists bld.place_cur, bld.place_up, bld.record_place, bld.wl_point, bld.wl_point_up, bld.wl_point_sub, bld.wl_point_place, bld.portal_place, bld.scattered_road_part,
  bld.wl_point_flag, bld.wl_text_cand, bld.wl_text, bld.wl_text_unconfirmed, bld.wl_text_token, bld.wl_unnamed, bld.alias_cur,
  bld.pin_text, bld.pin_word, bld.pin_wnorm, bld.pin_alias, bld.pin_hit, bld.pin_read, bld.place_centre, bld.wl_road_flag, bld.wl_road_name,
  bld.wl_point_named, bld.wl_union_named, bld.pin_union_fuzzy, bld.pin_pourashava;
\timing on

-- Places that are no longer current (docs/DATA.md "Places as built": Dhaka thanas reclassified
-- into the city corporations, unions converted to pourashavas, dissolved pourashavas) stand for
-- their successor: nothing is listed under a place that is not a live unit. The warehouse still
-- files works under them (9,577 Dhaka works under Banani, Demra … thanas on 9 Dec 2026).
create table bld.place_cur as
select place_id, case when status <> 'current' and successor_id is not null then successor_id else place_id end as cur_id
  from pub_next.place;
alter table bld.place_cur add primary key (place_id);
do $$
begin
  if exists (select 1 from bld.place_cur c join pub_next.place s on s.place_id = c.cur_id
              where c.cur_id <> c.place_id and s.status <> 'current') then
    raise exception 'a successor place is not current itself (pub_next.place.successor_id)';
  end if;
end $$;

-- place tree lookup: for every place, the union / upazila / district it lies in (a union whose
-- upazila was reclassified into a city corporation lies in that city corporation)
create table bld.place_up as
select p.place_id, p.tier,
       case when p.tier in ('union', 'pourashava') then p.place_id end as union_id,
       case when p.tier in ('upazila', 'city_corporation') then p.place_id
            when p.tier in ('union', 'pourashava') then pc.cur_id end as upazila_id,
       case when p.tier = 'district' then p.place_id else p.district_id end as district_id
  from pub_next.place p
  left join bld.place_cur pc on pc.place_id = p.parent_id;
alter table bld.place_up add primary key (place_id);

-- Method 0 (docs/LOCATE.md): coordinates typed in a record's title or description that the
-- warehouse did not read ("Latitude :" with a space, "Logitude", labels run together, degree
-- signs, DMS, the second and later pairs of a multi-site title: etl.typed_coords). Every pair read
-- is kept here with what became of it (the yield is measured from this table):
--   new              added to the pins below as a work_location row of its own (place_seq 100+,
--                    evidence gps_text, source title_gps), so every pin check applies unchanged
--   warehouse_read   the warehouse has a point of this record within about 20 m: nothing new
--   outside_bd       outside Bangladesh's box as typed: never a pin
--   swapped          latitude and longitude typed the other way round: not used until the owner
--                    decides (docs/LOCATE.md "Open owner decisions" 3)
--   outside_outline  in the box but in no upazila outline (sea, across the border): not a pin
--   far_from_named_place  more than about 2 km from every place the record's text names (set
--                    after pin_read below): not a pin
-- Rows go into the pins only while the gate typed_coords is on (app.loc_gate; it opens only on a
-- passing measurement on fixtures/typed_gps_labels.tsv, test_locate_fixtures.sh).
create table bld.title_gps as
with rec as (
  select r.record_id, case r.kind when 'plan' then 'plan_package' else r.kind end as kind, substr(r.record_id, 3) as src_id,
         r.title_en, r.description
    from pub_next.record r
   where r.kind in ('contract', 'tender', 'plan')
     and (r.title_en ~* '(lat|lon|lng|log|gps|°|º|অক্ষাংশ|দ্রাঘিমা|\d\.\d{4,}\s*[,;/]\s*\d|\m[ne]\s*[:.-]?\s*[0-9০-৯]{2}[.]|[0-9০-৯][.][0-9০-৯]+\s*[ne]\M)'
          or r.description ~* '(lat|lon|lng|log|gps|°|º|অক্ষাংশ|দ্রাঘিমা|\d\.\d{4,}\s*[,;/]\s*\d|\m[ne]\s*[:.-]?\s*[0-9০-৯]{2}[.]|[0-9০-৯][.][0-9০-৯]+\s*[ne]\M)')
), pairs as (
  -- (the description often repeats the title: a pair read in both is one)
  select distinct on (rec.record_id, round(c.lat, 5), round(c.lon, 5))
         rec.record_id, rec.kind, rec.src_id, c.field, c.seq, c.lat, c.lon, c.form, c.in_bd
    from rec, lateral (select t.*, 'title'::text as field from etl.typed_coords(rec.title_en) t
                       union all select d.*, 'description' from etl.typed_coords(rec.description) d) c
   order by rec.record_id, round(c.lat, 5), round(c.lon, 5), c.field desc, c.seq
), read as (
  select p.*, st_setsrid(st_point(p.lon, p.lat), 4326) as pt,
         exists (select 1 from src.work_location w
                  where w.kind = p.kind and w.record_no = p.src_id::bigint and w.precision = 'point'
                    and abs(w.lat - p.lat) < 0.0002 and abs(w.lon - p.lon) < 0.0002) as in_warehouse
    from pairs p where p.src_id ~ '^\d{1,18}$'
), placed as (
  select r.*,
         case when r.in_bd and r.form <> 'swapped' and not r.in_warehouse then
           (select u.place_id from pub_next.place u
             where u.tier in ('upazila', 'city_corporation') and u.status = 'current' and u.geom is not null
               and st_intersects(u.geom, r.pt) order by u.place_id limit 1) end as upazila_id
    from read r
)
select p.record_id, p.kind, p.src_id, p.field, p.lat, p.lon, p.pt, p.form, p.upazila_id, up.district_id,
       (100 + row_number() over (partition by p.record_id order by p.field desc, p.seq))::smallint as place_seq,
       count(*) over (partition by p.record_id) as n_pairs,
       o.office_district,
       case when not p.in_bd then 'outside_bd'
            when p.form = 'swapped' then 'swapped'
            when p.in_warehouse then 'warehouse_read'
            when p.upazila_id is null then 'outside_outline'
            else 'new' end as status,
       -- high: in an upazila the warehouse read from the record's text; medium: in the office's district
       -- or a district the warehouse read; low: elsewhere (as gps_only + low)
       case when exists (select 1 from src.work_location w where w.kind = p.kind and w.record_no = p.src_id::bigint
                                                        and w.upazila_area_id = p.upazila_id) then 'high'
            when up.district_id = o.office_district
              or exists (select 1 from src.work_location w where w.kind = p.kind and w.record_no = p.src_id::bigint
                                                            and w.district_area_id = up.district_id) then 'medium'
            else 'low' end as confidence
  from placed p
  left join bld.place_up up on up.place_id = p.upazila_id
  left join lateral (select w.office_district_area_id as office_district from src.work_location w
                      where w.kind = p.kind and w.record_no = p.src_id::bigint order by w.place_seq limit 1) o on true;
create index on bld.title_gps (kind, src_id);

-- Every point the pins below are built from: the warehouse's work_location and, while the gate is
-- on, the new typed pairs above (origin title_gps).
create view bld.wl as
select w.kind, w.record_id, w.place_seq, w.n_places, w.precision, w.evidence, w.confidence, w.area_id,
       w.district_area_id, w.district_en, w.upazila_area_id, w.upazila_en, w.union_area_id, w.road_code,
       w.road_in_map, w.lat, w.lon, w.matched_words, w.conflict, w.office_district_area_id,
       w.office_district_en, w.differs_from_office, w.office_name, w.read_at, w.record_no,
       'warehouse'::text as origin, null::text as form, null::text as field, null::bigint as n_pairs
  from src.work_location w
union all
select g.kind, g.src_id, g.place_seq, null::smallint, 'point', 'gps_text', g.confidence, g.upazila_id,
       g.district_id, null, null, null, null, null, null, g.lat, g.lon, null, null, g.office_district,
       null, g.district_id is distinct from g.office_district, null, null, g.src_id::bigint,
       'title_gps', g.form, g.field, g.n_pairs
  from bld.title_gps g
 where g.status = 'new' and coalesce((select enabled from app.loc_gate where method = 'typed_coords'), false);

create table bld.record_place (
  record_id text not null,
  precision smallint not null,
  place_id text,
  geom geometry(Geometry, 4326),
  road_code text,
  evidence text,
  confidence text,
  source text not null,
  differs_from_office bool,
  office_district_id text,
  conflict text,
  -- round 2, the location engine (docs/LOCATE.md "What is stored and shown"): which method gave
  -- the row (null: the warehouse's own reading or DeshMap's sharpening), the gazetteer feature,
  -- the licence of the geometry, the row's role (site | delivery | office), the stated chainage of
  -- a stretch, the facts behind "how we know where" (never coordinates), and the feature that
  -- agrees with a typed pin
  method text,
  feature_id text,
  licence text,
  role text,
  stretch_m int4range,
  how jsonb,
  corroborated_by text
);

-- warehouse work_location ---------------------------------------------------------------------
-- Pins: the union / upazila the point falls in by DeshMap's own outlines, so a pin always lies
-- inside the place it is listed under; where no outline holds it, the warehouse's area.
create table bld.wl_point as
select w.kind, w.record_id, w.place_seq, st_setsrid(st_point(w.lon, w.lat), 4326) as pt
  from bld.wl w where w.precision = 'point' and w.lat is not null and w.lon is not null;
create index on bld.wl_point using gist (pt);

-- Driven by the outline (one polygon against many points) so PostGIS reuses the prepared polygon.
create table bld.wl_point_up as
select distinct on (pt.kind, pt.record_id, pt.place_seq) pt.kind, pt.record_id, pt.place_seq, p.place_id
  from pub_next.place p join bld.wl_point pt on st_intersects(p.geom, pt.pt)
 where p.tier in ('upazila', 'city_corporation') and p.status = 'current'
 order by pt.kind, pt.record_id, pt.place_seq, p.place_id;
create table bld.wl_point_sub as
select distinct on (pt.kind, pt.record_id, pt.place_seq) pt.kind, pt.record_id, pt.place_seq, p.place_id, p.parent_id
  from pub_next.place p join bld.wl_point pt on st_intersects(p.geom, pt.pt)
 where p.tier in ('union', 'pourashava') and p.status = 'current'
 order by pt.kind, pt.record_id, pt.place_seq, (p.tier = 'union') desc, p.place_id;
create table bld.wl_point_place as
select u.kind, u.record_id, u.place_seq,
       case when s.parent_id = u.place_id then s.place_id else u.place_id end as place_id
  from bld.wl_point_up u
  left join bld.wl_point_sub s using (kind, record_id, place_seq);
create index on bld.wl_point_place (kind, record_id, place_seq);
create index on bld.wl_point_sub (kind, record_id, place_seq);

-- A road code the source reused far apart (pub.road.scattered): only the pieces of the line that
-- touch the upazila the record names; none -> the record stays at that upazila (P4).
create table bld.scattered_road_part as
with pairs as (
  select distinct w.road_code, w.upazila_area_id as upazila_id
    from src.work_location w join pub_next.road r using (road_code)
   where w.precision = 'road' and w.road_in_map and r.scattered
), parts as (
  select pr.road_code, pr.upazila_id, d.geom
    from pairs pr join pub_next.road r using (road_code), st_dump(r.geom) d
)
select pa.road_code, pa.upazila_id, st_multi(st_collect(pa.geom))::geometry(MultiLineString, 4326) as geom
  from parts pa join pub_next.place p on p.place_id = pa.upazila_id
 where st_intersects(pa.geom, p.geom)
 group by pa.road_code, pa.upazila_id;
create index on bld.scattered_road_part (road_code, upazila_id);

-- Pins that are not a site. A pin is drawn only when nothing says it is not the place of the
-- work; otherwise the record keeps the place its own text names. The text is read here by
-- DeshMap (the warehouse's union_area_id, which the first version of this rule relied on, is
-- empty on 91% of point rows; third independent check, 9 Dec 2026): a union or upazila named
-- explicitly ("X Union", "Union: X", "8 No X", "X Upazila", "Upazila: X") in the record's title,
-- description, award-page location or lot text, in the pin's district or the office's, one place
-- per name, the longest name read (a district's name is the district unless the text says
-- "X Union" / "X Upazila"; "X Pourashava" is not union X), a union only
-- inside the upazila the text names when it names one. Flags, first that applies:
--  * shared_point: one coordinate (to 5 decimals, about 1 m) given to records of two or more
--    works whose texts name two or more different unions (as DeshMap reads them, else as the
--    warehouse did: third check of L1, "Ramshil" and "Heron Union" typed one coordinate) - a
--    default the office typed for everything (25.09468, 88.59655 carries 16 works naming Patari, Aihai, Shironti and Sapahar
--    unions). Each record keeps the union its text names (P3), else the warehouse's
--    text-confirmed upazila (gps_confirmed) or the upazila its text names (P4), else its
--    district (P5).
--  * point_on_place_centre: within about 30 m of the centre of a union, pourashava, upazila or
--    district (DeshMap's outline centroid or label point, or the COD-AB centre): a centroid typed
--    as a site. The record keeps that place (P3 union, P4, P5 district).
--  * point_far_from_named_place: the text names exactly one union, of the pin's district or the
--    office's, and the pin lies more than about 2 km (0.02 degrees) outside its outline: the pin
--    contradicts the text and the named union stands (P3) - as the warehouse does for an upazila
--    (conflict gps_outside_named_place). Closer than 2 km is outline noise (union outlines are an
--    older survey than the upazila outlines). Until the second check of L1 (10 Dec 2026) only a
--    union of the pin's district counted, so a pin typed across a district line was drawn:
--    "Pakutia Union … Nagarpur, Tangail" pinned in Khas Pukuria, Sirajganj, 18 km away; 83 typed
--    pairs and 132 of the warehouse's pins, read by hand mostly a wrong longitude. When DeshMap
--    reads no union, the one union the warehouse read from the same text (its union_name rows,
--    bld.wl_union_named) is that union (third check of L1, 11 Dec 2026: "… under Lowkati Union
--    [Latitude:22.2324894 …] Patuakhali Sadar" was drawn 20 km away in Mirzaganj, a coordinate the
--    warehouse itself had refused, gps_outside_named_place). Not when the
--    pin lies in a union of another upazila whose name is the one the text gives, give or take a letter
--    (one letter off or the same consonant skeleton): the reading took the wrong one of two
--    namesakes and the pin settles which (fourth independent check, 9 Dec 2026: "Sonaray Union,
--    Upazila: Sadar, Dist: Nilphamari" was read as Sonaray of Domar, the pin lies in Sonaroy of
--    Nilphamari Sadar; "Dewpara Union … Godagari" as Dwippur of Bagmara, the pin in Deopara,
--    Godagari: 13 of 2,099 demotions). Two such unions of one upazila (Padua / Parua, Rangunia)
--    stay demoted: there the text's spelling is all there is to go by. When neither reading finds
--    a union, the unions a loose reading of the text's union names matches (bld.pin_union_fuzzy,
--    below) stand instead: none within 2 km and the pin is not drawn (independent check of the
--    stage-1 fixes, 11 Dec 2026: "Anahola Union" pinned 14 km away, in Sandhanpur).
--  * point_far_from_named_upazila: a pair DeshMap read itself (method 0) whose text names no
--    union but exactly one upazila by name ("X Upazila", "Upazila: X") and lies more than about
--    2 km outside it: the named upazila stands (P4). "under roughanathpur union … Harinakundu
--    Upazila jhenaidah" was pinned 12 km away in Kaliganj, let through by the warehouse's reading
--    of "jhenaidah" as Jhenaidah Sadar. Not when the pin lies within 2 km of another upazila the
--    text names as a bare word (not a district's name): the award page of C-708896 says "Chilmari
--    Upazila", its title "Bhitorband Union … Nageswari", and the pin is in Bhitarband, Nageswari.
--    (Not for the warehouse's own pins: a sample of 25 such
--    cases was mostly misreadings - "District Jashore", an office's name - and the warehouse
--    already tests its pins against the upazila its own reading names.)
--  * coarse_point: latitude or longitude typed with at most 2 decimals (about 1 km): the
--    union or pourashava the point falls in (P3 / P4), else its upazila.
-- current places by every spelling (not acronyms), with their district
create table bld.alias_cur as
select a.alias_norm, a.place_id, coalesce(p.district_id, p.place_id) as district_id
  from pub_next.place_alias a join pub_next.place p using (place_id)
 where p.status = 'current' and coalesce(a.source, '') <> 'acronym';
create index on bld.alias_cur (alias_norm);

create table bld.pin_text as
select distinct on (w.rid) w.rid, w.kind, w.record_id, pu.place_id as pin_upazila, up.district_id as pin_district,
       w.office_district_area_id as office_district,
       -- (words glued together are split first: "Jame-E-MosqueUnion Dhulashar", "UnionDhulashar",
       -- "Sakhipur PourashavaLatitude" - second independent check of the stage-1 fixes, 12 Dec 2026:
       -- no reading saw the union of 11 works whose plan and contract were pinned 2-20 km from it)
       regexp_replace(regexp_replace(regexp_replace(
         concat_ws(' . ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location',
         r.detail ->> 'package_name',
         (select string_agg(concat_ws(' ', l.location, l.identification), ' . ') from src.egp_tender_lot l
           where l.tender_id = r.tender_id)), '[''’`]', '', 'g'),
         '([a-z])(Union|UNION|Pou?r[aou]?s+h?[aou]?(v|b|bh)?a|Paurashava|Municipality|Upazil+a|Latit\w*|Lattit\w*|Longit\w*|District)', '\1 \2', 'g'),
         '\m(Union|UNION|Pou?r[aou]?s+h?[aou]?(v|b|bh)?a|Paurashava)([A-Z])', '\1 \3', 'g') as txt
  from (select w.*, case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no as rid
          from bld.wl w where w.precision = 'point' and w.lat is not null and w.lon is not null) w
  join pub_next.record r on r.record_id = w.rid
  left join bld.wl_point_up pu on pu.kind = w.kind and pu.record_id = w.record_id and pu.place_seq = w.place_seq
  left join bld.place_up up on up.place_id = pu.place_id
 -- (the first point gives the district a name is read in; of a title's own pairs, one in the
 -- office's district before one typed far away: "(22.291976,89.013617)" beside four pairs in Pirojpur)
 order by w.rid, (w.origin = 'title_gps' and up.district_id is distinct from w.office_district_area_id), w.place_seq;
alter table bld.pin_text add primary key (rid);

-- words, each normalised once (dm_norm of a phrase = its words normalised, joined by a space)
create table bld.pin_word as
select t.rid, q.i, q.w
  from bld.pin_text t,
       unnest(regexp_split_to_array(btrim(regexp_replace(left(t.txt, 1500), '[^a-zA-Z0-9ঀ-৿]+', ' ', 'g')), ' ')) with ordinality q(w, i)
 where q.w <> '';
create table bld.pin_wnorm as select w, public.dm_norm(w) as n from (select distinct w from bld.pin_word) d;
alter table bld.pin_wnorm add primary key (w);

create table bld.pin_alias as
select a.alias_norm, a.place_id, p.tier, up.upazila_id, up.district_id,
       -- a district's name ("Chandpur") is that district unless the text says "Chandpur Union"
       exists (select 1 from bld.alias_cur d join pub_next.place dp on dp.place_id = d.place_id
                where d.alias_norm = a.alias_norm and dp.tier in ('district', 'division')) as district_name
  from bld.alias_cur a join pub_next.place p using (place_id) join bld.place_up up using (place_id)
 where p.tier in ('union', 'upazila', 'city_corporation') and length(a.alias_norm) >= 4
   -- generic words that some sources list as a place's name ("Upazila: Sadar" is not Sadarpur)
   and a.alias_norm not in (select public.dm_norm(x) from unnest(string_to_array(
         'sadar,sador,sodor,nagar,bazar,bazaar,para,char,uttar,dakshin,purba,paschim,madhya,north,south,east,west,'
         'model,city,union,upazila,upazilla,thana,pourashava,paurashava,municipality,ward,village,mouza', ',')) x);
create index on bld.pin_alias (alias_norm);

create table bld.pin_hit as
with x as (
  select p.rid, p.i, n.n, lower(p.w) as lw from bld.pin_word p join bld.pin_wnorm n using (w)
), y as (
  select rid, i, n, lag(lw) over v as prev_word, lead(n) over v as n2, lead(n, 2) over v as n3,
         lead(lw) over v as next1, lead(lw, 2) over v as next2, lead(lw, 3) over v as next3
    from x window v as (partition by rid order by i)
), runs as (
  select rid, i, 1 as len, n as run, prev_word, next1 as next_word from y
  union all select rid, i, 2, n || ' ' || n2, prev_word, next2 from y where n2 is not null
  union all select rid, i, 3, n || ' ' || n2 || ' ' || n3, prev_word, next3 from y where n3 is not null
)
select r.rid, r.i, r.len, r.run, a.place_id, a.tier, a.upazila_id, a.district_id, t.pin_district, a.district_name,
       -- (a name that itself ends in "union", "Fulbari Union", says so)
       etl.bn_fold(coalesce(r.next_word, '')) ~ etl.bn_fold('^(union|unoin|uinon|up|u|ইউনিয়ন|ইউনিয়নের|ইউপি|পরিষদ)$') or r.run ~ ' (union|unian|up)$' as next_union,
       etl.bn_fold(coalesce(r.prev_word, '')) ~ etl.bn_fold('^(union|unoin|uinon|no|nong|নং|ইউনিয়ন|ইউপি)$') as prev_union,
       coalesce(r.next_word, '') ~ '^(up[a-z]*z[a-z]*l+a|upz|thana|sadar|উপজেলা|উপজেলার)$' as next_upazila,
       coalesce(r.prev_word, '') ~ '^(up[a-z]*z[a-z]*l+a|upz|thana|উপজেলা)$' as prev_upazila,
       -- "X District", "X Pourashava": neither a union nor an upazila of that name
       coalesce(r.next_word, '') ~ '^(district|dist|zila|zilla|জেলা|জেলার|pou?ra?sh?a?[bv]?a|paurashava|municipality|পৌরসভা|city)$' as next_other,
       coalesce(r.prev_word, '') ~ '^(district|dist|zila|zilla|জেলা)$' as prev_district
  from runs r join bld.pin_text t using (rid)
  join bld.pin_alias a on a.alias_norm = r.run
 where a.district_id in (t.pin_district, t.office_district);

create index on bld.pin_hit (rid);

create table bld.pin_read as
with h0 as (
  -- the longest name only: "Char Bhurungamari Union" is not Bhurungamari union
  select * from bld.pin_hit h
   where not exists (select 1 from bld.pin_hit l where l.rid = h.rid and l.len > h.len
                       and l.i <= h.i and l.i + l.len >= h.i + h.len)
), h as (
  select * from h0
   where (tier = 'union' and (next_union or (prev_union and not next_upazila and not next_other and not district_name)))
      or (tier in ('upazila', 'city_corporation') and not next_union and not prev_district
          and (next_upazila or (prev_upazila and not district_name))
          and not (next_other and not prev_upazila))
), upz_runs as (
  select * from h
   where tier in ('upazila', 'city_corporation')
     and not exists (select 1 from h o where o.rid = h.rid and o.i = h.i and o.run = h.run
                       and o.place_id <> h.place_id and o.tier = h.tier)
), named_upazila as (
  select rid, array_agg(distinct place_id) as upz from upz_runs group by rid
), cand as (
  -- a union counts only inside the upazila the same text names, when it names one ("Union
  -- Dewpara … Godagari Upazila": a Dewpara elsewhere in the district is not it)
  select h.* from h left join named_upazila n using (rid)
   where h.tier <> 'union' or n.upz is null or h.upazila_id = any (n.upz)
), runs as (
  -- one place per name
  select * from cand
   where not exists (select 1 from cand o where o.rid = cand.rid and o.i = cand.i and o.run = cand.run
                       and o.place_id <> cand.place_id and o.tier = cand.tier)
), pick as (
  -- "X Union" before "Union X" (in "Kodalia Union, Kaliakoir Upazila" the word after "Union"
  -- starts the next phrase)
  select r.* from runs r
   where r.tier <> 'union' or r.next_union
      or not exists (select 1 from runs o where o.rid = r.rid and o.tier = 'union' and o.next_union)
)
select t.rid,
       array_agg(distinct p.place_id) filter (where p.tier = 'union') as unions,
       array_agg(distinct p.run) filter (where p.tier = 'union') as union_runs,
       array_agg(distinct coalesce(p.upazila_id, p.place_id)) filter (where p.tier in ('union', 'upazila', 'city_corporation')) as upazilas,
       array_agg(distinct p.place_id) filter (where p.tier = 'union' and p.district_id = t.pin_district) as unions_here,
       array_agg(distinct p.place_id) filter (where p.tier in ('upazila', 'city_corporation') and p.district_id = t.pin_district) as upazilas_here,
       -- the upazilas the text names itself ("X Upazila", "Upazila: X"), not those of the unions it names
       array_agg(distinct p.place_id) filter (where p.tier in ('upazila', 'city_corporation')) as upazilas_named
  from bld.pin_text t left join pick p using (rid)
 group by t.rid;
alter table bld.pin_read add primary key (rid);

-- Method 0, one more test before a typed pair DeshMap read becomes a pin: it must agree with the
-- place the record's text names (the warehouse refuses its own typed pins the same way,
-- conflict gps_outside_named_place). Measured on the first build of round 2 (10 Dec 2026): of
-- 13,459 new pairs, 7,504 lay more than 2 km outside every upazila the text names, read by the
-- warehouse or by pin_read above - "Under Taltali Upazila, Dist: Barguna" typed with a point in
-- Sherpur, 313 km away; "Upazila: Patiya" with a point in Monpura, 88 km. Kept: a pair within
-- about 2 km (0.02 degrees) of an upazila the text names; when the text names no upazila, one in
-- a district it names; when it names neither, one in the office's district. Every other pair is
-- 'far_from_named_place' and is not a pin; the record keeps the places its text gives. (bld.wl
-- reads the status each time it is used, so the pin steps below see only the pairs kept; the
-- point tables built above hold the others too, which are never looked up again.)
update bld.title_gps g set status = 'far_from_named_place'
  from (
    select g.record_id, g.place_seq,
           array_remove(array_agg(distinct coalesce(pc.cur_id, w.upazila_area_id))
                          filter (where w.precision in ('union', 'upazila', 'city_corporation', 'road')
                                    and coalesce(w.evidence, '') !~ '^office'), null)
             || coalesce(max(rd.upazilas), '{}') as upazilas,
           array_remove(array_agg(distinct w.district_area_id)
                          filter (where w.precision is distinct from 'not_stated' and coalesce(w.evidence, '') !~ '^office'), null) as districts
      from bld.title_gps g
      left join src.work_location w on w.kind = g.kind and w.record_no = g.src_id::bigint and w.place_seq < 100
      left join bld.place_cur pc on pc.place_id = w.upazila_area_id
      left join bld.pin_read rd on rd.rid = g.record_id
     where g.status = 'new'
     group by g.record_id, g.place_seq
  ) n
 where g.record_id = n.record_id and g.place_seq = n.place_seq
   and case when cardinality(n.upazilas) > 0 then
              not exists (select 1 from pub_next.place p where p.place_id = any (n.upazilas) and p.geom is not null
                            and st_dwithin(p.geom, g.pt, 0.02))
              and not (g.upazila_id = any (n.upazilas))
            when cardinality(n.districts) > 0 then not (g.district_id = any (n.districts))
            else g.district_id is distinct from g.office_district end;

-- A title of one site that gives one pair, with a description giving another pair more than about
-- 2 km from it: two coordinates for one site, at most one right, and DeshMap cannot know which
-- (independent check of stage-1 fixes, 11 Dec 2026: C-411621, one mosque "at Union: Solua", its
-- title pair 8 km from Solua, its description pair copied from the record before it, a mosque in
-- Sardah). Neither new pair is a pin ('pairs_disagree'); the record keeps the places its text
-- names. (5 records on 11 Dec 2026; a title with two or more pairs lists several sites.)
update bld.title_gps g set status = 'pairs_disagree'
  from (
    select d.record_id
      from bld.title_gps d join bld.title_gps t on t.record_id = d.record_id and t.field = 'title'
       and t.status in ('new', 'warehouse_read', 'far_from_named_place')
     where d.field = 'description' and d.status = 'new'
       and (select count(*) from bld.title_gps x where x.record_id = d.record_id and x.field = 'title') = 1
       and not st_dwithin(d.pt, t.pt, 0.02)
  ) x
 where g.record_id = x.record_id and g.status = 'new';

-- A drawn pin within about 2 km of the one union its text names, but outside that union's
-- outline, is listed under the named union (P1 still, evidence pin_union_from_text). Union
-- outlines are an older survey; inside that 2 km band the outline is noise and the text is the
-- better witness (review round 1, 9 Dec 2026: "Improvement of Fazu miar hat Zame-E-Mosjid under
-- Char Kadira Union" headlined "in Torabganj union", the pin 366 m outside Char Kadira; 2,186
-- such pins). Not when the pin lies in a namesake (a union spelled like the name, give or take
-- a letter or with the same consonant skeleton): there the pin settles which namesake is meant.
-- Pins farther than 2 km are point_far_from_named_place below (not drawn).
create table bld.wl_point_named as
select distinct on (w.kind, w.record_id, w.place_seq) w.kind, w.record_id, w.place_seq, nu.place_id
  from bld.wl w
  join bld.pin_read rd on rd.rid = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
  join pub_next.place nu on nu.place_id = any (rd.unions_here)
  left join bld.wl_point_sub s on s.kind = w.kind and s.record_id = w.record_id and s.place_seq = w.place_seq
  left join bld.wl_point_place pp on pp.kind = w.kind and pp.record_id = w.record_id and pp.place_seq = w.place_seq
 where w.precision = 'point' and w.lat is not null and w.lon is not null
   -- the one union the text names; for a pair DeshMap read from a multi-site title (method 0),
   -- the one named union within 2 km of the pin
   and ((cardinality(rd.unions) = 1 and cardinality(rd.unions_here) = 1)
        or (w.origin = 'title_gps'
            and (select count(*) from pub_next.place n2 where n2.place_id = any (rd.unions_here) and n2.geom is not null
                   and st_dwithin(st_setsrid(st_point(w.lon, w.lat), 4326), n2.geom, 0.02)) = 1))
   -- listed elsewhere: in another union, or (union and upazila outlines being two surveys) under
   -- another upazila although inside the named union's own outline
   and pp.place_id is distinct from nu.place_id
   and nu.geom is not null and st_dwithin(st_setsrid(st_point(w.lon, w.lat), 4326), nu.geom, 0.02)
   and (s.place_id is not distinct from nu.place_id or not exists (
     select 1 from pub_next.place_alias a cross join unnest(rd.union_runs) r(run)
      where a.place_id = s.place_id and coalesce(a.source, '') <> 'acronym'
        and (a.alias_norm = r.run
             or (abs(length(a.alias_norm) - length(r.run)) <= 1 and levenshtein(a.alias_norm, r.run) <= 1)
             or (length(public.dm_skel(r.run)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(r.run)))))
 order by w.kind, w.record_id, w.place_seq, nu.place_id;
alter table bld.wl_point_named add primary key (kind, record_id, place_seq);

-- centres a pin must not sit on
create table bld.place_centre as
select p.place_id, p.tier, st_centroid(p.geom) as c from pub_next.place p
 where p.geom is not null and p.status = 'current' and p.tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
union all
select p.place_id, p.tier, p.centre from pub_next.place p
 where p.centre is not null and p.status = 'current' and p.tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
union all
select p.place_id, p.tier, st_setsrid(st_point(h.center_lon, h.center_lat), 4326)
  from src.hdx_admin_unit h join pub_next.place p on h.pcode in (p.pcode, p.pcode_v03)
 where h.center_lat is not null and p.status = 'current'
   and p.tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district');
create index on bld.place_centre using gist (c);

-- The one union the warehouse read from the record's text (its union_name rows; third independent
-- check of L1, 11 Dec 2026): where DeshMap's own reading finds no union - a spelling it does not
-- know, "Lowkati", "Bodorpur", "Harivasa" - the warehouse's union is the one the text names. Its
-- rows with conflict gps_outside_named_place are the warehouse refusing that very coordinate.
create table bld.wl_union_named as
select w.kind, w.record_no, min(coalesce(pc.cur_id, w.union_area_id)) as union_id
  from src.work_location w
  left join bld.place_cur pc on pc.place_id = w.union_area_id
  join pub_next.place p on p.place_id = coalesce(pc.cur_id, w.union_area_id) and p.tier = 'union'
 where w.precision = 'union' and w.evidence = 'union_name' and w.place_seq < 100
 group by w.kind, w.record_no having count(distinct coalesce(pc.cur_id, w.union_area_id)) = 1;
alter table bld.wl_union_named add primary key (kind, record_no);

-- The unions a text names in a spelling neither DeshMap's reading (pin_read) nor the warehouse's
-- knows, or in a form pin_read leaves alone ("Union: Dauki, Upazila: Alamdanga", "Union: Narail"
-- where Narail is also a district) - independent check of the stage-1 fixes, 11 Dec 2026:
-- "Anahola Union" pinned 14 km away in Sandhanpur, "Chowkibari Union, Dhunat" 14 km away in
-- Bohail, Sariakandi, "Fatepur Union, Mirzapur" 11 km away in Dhamrai; about 700 pins were drawn
-- as exact far from the union their text names. The names beside each "union" / "UP" word -
-- before it ("X Union", "Char X Union", "X Sadar Union"; not "X Pourashava Union") and after it
-- ("Mosque Union X", "Union: X"; not "Union X Upazila" when X is an upazila's name, not "Union X
-- Pourashava") - are compared with the unions of the pin's upazila and of the upazilas the text
-- names: the same name, one letter off, the same consonant skeleton, the same core without a
-- direction word ("East Elisha" and Purba / Paschim Ilisha), or, for one word of five letters or
-- more, the spelling test of the sibling rule of 50_work.sql (etl.same_name_word: Mokamtola /
-- Mokamtala; not its first-five-letters shortcut). A text none of whose names matches there is
-- compared, strictly (the same name, one letter off, the same skeleton, the same name without a
-- direction word), with the unions of the pin's district and the office's ("Heron Union … Kotwalipara"
-- is Hiran). bld.wl_point_flag tests a pin against these only when neither reading found a union:
-- with no matched union within about 2 km, the pin is point_far_from_named_place.
create table bld.pin_union_fuzzy as
with tok as (
  select x.* from (
    select p.rid, p.i, lower(p.w) as w,
           -- (a coordinate run on to a name: "NazirpurLatitude23")
           regexp_replace(lag(lower(p.w)) over v, '(latitude|lattitude|latitued|latit|longitude)\w*$', '') as b1,
           lag(lower(p.w), 2) over v as b2,
           regexp_replace(lead(lower(p.w)) over v, '(latitude|lattitude|latitued|latit|longitude)\w*$', '') as a1,
           lead(lower(p.w), 2) over v as a2, lead(lower(p.w), 3) over v as a3
      from bld.pin_word p
    window v as (partition by p.rid order by p.i)) x
   where x.w ~ '^(union|unoin|uinon|up|ইউনিয়ন|ইউনিয়নের|ইউপি)$'
), s as (
  select t.*,
    -- words that are not a union's name: link words, what a work is, labels of the text
    '^(under|uner|inder|this|each|same|that|from|with|different|various|other|parishad|sadar|'
    || 'p[aou]{1,2}r[aou]?s+h?[aou]?(v|b|bh)?a|municipality|lat|latitude\w*|lattitude\w*|long\w*|the|and|of|no|nong|nos|'
    || 'ward|word|for|at|in|by|to|name|named|village|vill|gram|upazila\w*|upazilla\w*|upojela|thana|district|dist|zila|zilla|'
    || 'mosque|mosq|msque|mosjid|masjid|mosjed|jame|mondir|mandir|temple|church|girza|girja|graveyard|gorosthan|kabarsthan|'
    || 'eidgah|eidgha|idgah|madrasa|madrasha|madrasah|school|college|gps|rgps|high|primary|bazar|bazaar|road|house|bari|'
    || 'field|math|shosan|soshan|shoshan|samity|club|office|bhaban|market|ghat|complex|center|centre|wall|boundary|'
    || 'construction|improvement|repair|renovation|development|project|package|union|up|[0-9]+|[a-z]|ইউনিয়ন|ইউপি|নং|পরিষদ)$' as stop,
    '^(char|uttar|dakshin|dakhin|dakkhin|purba|purbo|paschim|poschim|pashchim|north|south|east|west|boro|bara|baro|choto|'
    || 'chhota|moddho|madhya|nayon|natun|notun|purana|puran)$' as pre
    from tok t
   -- "X Pourashava Union": the pourashava; "Union: Pourashava", a label (C-368921, "(Mamun Nagar).
   -- Union:Pourashava/Dharmai", is in Dhamrai Paurashava)
   where coalesce(t.b1, '') !~ '^(p[aou]{1,2}r[aou]?s+h?[aou]?(v|b|bh)?a|municipality|পৌরসভা)$'
     and coalesce(t.a1, '') !~ '^(p[aou]{1,2}r[aou]?s+h?[aou]?(v|b|bh)?a|municipality|পৌরসভা)$'
), phrase as (
  -- "X Union", "Char X Union", "X Sadar Union", "X Dakshin Union" (the direction after the name),
  -- "X Bazar Union" (a union named after its market: "Jawa Bazar Union" is Jawar Bazar)
  select rid, case when b1 = 'sadar' or (b1 ~ pre and b1 <> 'char') then b2 end as n1x,
         case when b1 = 'sadar' then null when b1 ~ pre or b1 ~ '^(bazar|bazaar|hat|ghat)$' then b2 || ' ' || b1
              when b2 ~ pre then b2 || ' ' || b1 when b2 is not null and b2 !~ stop then b2 || ' ' || b1 end as n2,
         case when b1 = 'sadar' or b1 ~ pre or b1 ~ '^(bazar|bazaar|hat|ghat)$' then null else b1 end as n1,
         b2 ~ pre and b1 !~ pre as pre_only, false as before_upazila, null::text as a3
    from s where b1 is not null
     and ((b1 !~ stop and b1 !~ pre)
          or ((b1 = 'sadar' or (b1 ~ pre and b1 <> 'char') or b1 ~ '^(bazar|bazaar|hat|ghat)$')
              and b2 is not null and b2 !~ stop and b2 !~ pre))
  union all
  -- "Mosque Union X", "Union: X", "Union: X, Upazila: Y"; not "Union X Pourashava"
  select rid, null, case when a1 ~ pre then a1 || ' ' || a2 when a2 is not null and a2 !~ stop then a1 || ' ' || a2 end, a1, a1 ~ pre,
         coalesce(a2, '') ~ '^(upa?zil+a\w*|upojela|thana|উপজেলা|উপজেলার)$', a3
    from s where a1 is not null and a1 <> '' and a1 !~ stop
     and coalesce(a2, '') !~ '^(p[aou]{1,2}r[aou]?s+h?[aou]?(v|b|bh)?a|municipality|পৌরসভা)$'
), names as (
  select distinct rid, n from phrase
   cross join lateral (values (case when not pre_only then public.dm_norm(coalesce(n1x, n1)) end), (public.dm_norm(n2)),
                              (replace(public.dm_norm(n2), ' ', ''))) v(n)
   where n is not null and length(n) >= 3
     -- ("Union Shibganj Upazila": the word after "union" is the upazila's name, spelled within a
     -- letter - "Paikot Union, Kahalo Upazila" is not Kahaloo union, C-2724972. Not "Union:
     -- Mohonpur, Upazila: Godagari" nor "union: Gouripur, Upazila: Gouripur", where an upazila's
     -- name follows "Upazila": X is the union, as the text says - second independent check of the
     -- stage-1 fixes, 12 Dec 2026, C-748805, C-221564, pinned 14 and 7 km from it)
     and not (before_upazila
              and exists (select 1 from pub_next.place_alias ua where ua.tier in ('upazila', 'city_corporation')
                             and (ua.alias_norm = v.n or (length(v.n) >= 5 and abs(length(ua.alias_norm) - length(v.n)) <= 1
                                                          and levenshtein(ua.alias_norm, v.n) <= 1)))
              and not exists (select 1 from pub_next.place_alias ua where ua.tier in ('upazila', 'city_corporation')
                                 and ua.alias_norm = public.dm_norm(phrase.a3)
                                 and not exists (select 1 from pub_next.place_alias d where d.alias_norm = ua.alias_norm and d.tier = 'district')))
), upz as (
  -- the upazilas of the record's pins and those its text names by name (not a district's name)
  select distinct t.rid, pu.place_id as upazila_id
    from bld.pin_text t join bld.wl_point_up pu on pu.kind = t.kind and pu.record_id = t.record_id
  union
  select distinct h.rid, coalesce(h.upazila_id, h.place_id)
    from bld.pin_hit h where h.tier in ('upazila', 'city_corporation') and (not h.district_name or h.len >= 2)
  union
  -- (and the upazilas the warehouse read from the text: "Fotepur Union, Upazila : Mirzapur,
  -- District: Tangail" bought by an office in Dhaka)
  select distinct t.rid, coalesce(pc.cur_id, w.upazila_area_id)
    from bld.pin_text t join src.work_location w on w.kind = t.kind and w.record_no = substr(t.rid, 3)::bigint
    left join bld.place_cur pc on pc.place_id = w.upazila_area_id
   where w.place_seq < 100 and w.precision in ('union', 'upazila') and w.upazila_area_id is not null
     and coalesce(w.evidence, '') !~ '^office' and t.rid ~ '^[A-Z]-[0-9]{1,18}$'
), cand as (
  select distinct z.rid, a.place_id, a.alias_norm, regexp_replace(a.alias_norm, '^.*\s', '') as lw, public.dm_skel(a.alias_norm) as sk,
         replace(regexp_replace(a.alias_norm, '\m(char|utar|uttar|daksin|dakshin|dakhin|dakkhin|purba|purbo|pascim|paschim|poschim|pashchim|north|south|east|west|madhya|modho|moddho)\M', '', 'g'), ' ', '') as core,
         -- (the name without its direction word but with "char", run together: "Chardukhiya UP" is
         -- Purba and Paschim Char Dukhia, C-659453)
         replace(regexp_replace(a.alias_norm, '\m(utar|uttar|daksin|dakshin|dakhin|dakkhin|purba|purbo|pascim|paschim|poschim|pashchim|north|south|east|west|madhya|modho|moddho)\M', '', 'g'), ' ', '') as dcore
    from upz z join bld.place_up pu on pu.upazila_id = z.upazila_id and pu.tier = 'union'
    join pub_next.place u on u.place_id = pu.place_id and u.status = 'current'
    join pub_next.place_alias a on a.place_id = u.place_id and coalesce(a.source, '') <> 'acronym'
), m_upz as (
  select n.rid, c.place_id
    from names n join cand c on c.rid = n.rid
   cross join lateral (select public.dm_skel(n.n) as sk,
                              replace(regexp_replace(n.n, '\m(char|utar|uttar|daksin|dakshin|dakhin|dakkhin|purba|purbo|pascim|paschim|poschim|pashchim|north|south|east|west|madhya|modho|moddho)\M', '', 'g'), ' ', '') as core) k
   where c.alias_norm = n.n or replace(c.alias_norm, ' ', '') = n.n
      or (length(n.n) >= 4 and abs(length(c.alias_norm) - length(n.n)) <= 1 and levenshtein(c.alias_norm, n.n) <= 1)
      or (length(k.sk) >= 3 and c.sk = k.sk)
      or (length(k.core) >= 5 and length(c.core) >= 5 and abs(length(c.core) - length(k.core)) <= 1 and levenshtein(c.core, k.core) <= 1)
      -- ("Paschin Char Umed Union": Paschim Char Umed, by its core "umed", C-8570)
      or (length(k.core) >= 4 and n.n ~ ' ' and c.core = k.core)
      or (length(c.dcore) >= 6 and n.n !~ ' ' and abs(length(c.dcore) - length(n.n)) <= 1 and levenshtein(c.dcore, n.n) <= 1)
      -- (the sibling rule's spelling test without its first-five-letters shortcut: "Chandramohon"
      -- is not Chandpura)
      or (n.n !~ ' ' and length(n.n) >= 5 and length(c.lw) >= 5 and c.lw !~ '^(char|uttar|dakshin|purba|paschim|bara|boro)' and n.n !~ '^(char|uttar|dakshin|purba|paschim|bara|boro)'
          and (c.lw || ' ' || n.n) !~ '\m(n[ao]g[ao]r|para|gram|bazar|bazaar|hat|ganj|pur|t[ao]la|kandi|dia|char)\M'
          and (public.levenshtein(c.lw, n.n) <= 1 or public.similarity(c.lw, n.n) >= 0.5))
), m_dist as (
  -- a text none of whose names matched a union of those upazilas: the unions of the pin's
  -- district and the office's, strictly
  select n.rid, a.place_id
    from names n join bld.pin_text t on t.rid = n.rid
    join bld.place_up pu on pu.district_id in (t.pin_district, t.office_district) and pu.tier = 'union'
    join pub_next.place u on u.place_id = pu.place_id and u.status = 'current'
    join pub_next.place_alias a on a.place_id = u.place_id and coalesce(a.source, '') <> 'acronym'
   where not exists (select 1 from m_upz m where m.rid = n.rid)
     and (a.alias_norm = n.n or replace(a.alias_norm, ' ', '') = n.n
          or (length(n.n) >= 4 and abs(length(a.alias_norm) - length(n.n)) <= 1 and levenshtein(a.alias_norm, n.n) <= 1)
          or (length(public.dm_skel(n.n)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(n.n))
          -- ("Gupti Union": Gupti Paschim and Gupti Purba, by the name without its direction word)
          or (length(n.n) >= 5 and n.n = replace(regexp_replace(a.alias_norm, '\m(char|utar|uttar|daksin|dakshin|dakhin|dakkhin|purba|purbo|pascim|paschim|poschim|pashchim|north|south|east|west|madhya|modho|moddho)\M', '', 'g'), ' ', '')))
)
select rid, array_agg(distinct place_id order by place_id) as unions
  from (select * from m_upz union all select * from m_dist) m
 group by rid;
alter table bld.pin_union_fuzzy add primary key (rid);

-- The pourashavas a text names ("Under Shakhipur Pouroshava", "Narail Pourashava", "Sinra
-- Pourashava, Upazila Singra"): the one or two words before the pourashava word, matched with the
-- pourashavas of the pin's district, the office's and those of the upazilas the text names - the
-- same name, one letter off (five letters or more) or the same consonant skeleton. Second
-- independent check of the stage-1 fixes, 12 Dec 2026: no test compared a pin with the pourashava
-- its text names, and 124 pins were drawn 2-34 km from it, in another upazila or district
-- ("… Under Shakhipur Pouroshava, Upazila: Sakhipur" pinned 16.6 km away in Kanchanpur, Basail;
-- "Chapainawabganj Pourashava" in Godagari, Rajshahi). bld.wl_point_flag tests the pin against
-- them (point_far_from_named_pourashava). A pourashava with no outline (36 of 330) is not tested.
create table bld.pin_pourashava as
-- (materialized, the spellings' skeletons computed once: computed per pair, the first version ran
-- for more than ten minutes)
with tok as materialized (
  select p.rid, lower(p.w) as w, lag(lower(p.w)) over v as b1, lag(lower(p.w), 2) over v as b2
    from bld.pin_word p
  window v as (partition by p.rid order by p.i)
), named as materialized (
  select distinct t.rid, v.n, public.dm_skel(v.n) as sk
    from tok t
   cross join lateral (values (public.dm_norm(t.b1)),
                              (case when t.b2 !~ '^(under|uner|of|in|at|the|and|union|up|no|ward|word|[0-9]+|[a-z])$' then public.dm_norm(t.b2 || ' ' || t.b1) end),
                              (case when t.b2 !~ '^(under|uner|of|in|at|the|and|union|up|no|ward|word|[0-9]+|[a-z])$' then replace(public.dm_norm(t.b2 || ' ' || t.b1), ' ', '') end)) v(n)
   where t.w ~ '^(p[aou]{1,2}r[aou]?s+h?[aou]?(v|b|bh)?a|paurashava|pourosova|municipality|পৌরসভা|পৌরসভার)$'
     and t.b1 !~ '^(under|uner|inder|of|in|at|the|and|union|up|no|nong|ward|word|sadar|model|city|this|same|[0-9]+|[a-z])$'
     and v.n is not null and length(v.n) >= 3
), dists as materialized (
  select t.rid, t.pin_district as district_id from bld.pin_text t where t.pin_district is not null and t.rid in (select rid from named)
  union select t.rid, t.office_district from bld.pin_text t where t.office_district is not null and t.rid in (select rid from named)
  union select h.rid, h.district_id from bld.pin_hit h
         where h.tier in ('upazila', 'city_corporation') and not h.district_name and h.rid in (select rid from named)
), pal as materialized (
  select pu.district_id, p.place_id, p.geom is not null as outlined, a.alias_norm, public.dm_skel(a.alias_norm) as sk
    from bld.place_up pu join pub_next.place p on p.place_id = pu.place_id and p.status = 'current'
    join pub_next.place_alias a on a.place_id = p.place_id and coalesce(a.source, '') <> 'acronym'
   where pu.tier = 'pourashava'
), m as (
  select n.rid, a.place_id, a.outlined, (a.alias_norm = n.n or replace(a.alias_norm, ' ', '') = n.n) as exact
    from named n
    join dists d on d.rid = n.rid
    join pal a on a.district_id = d.district_id
   where a.alias_norm = n.n or replace(a.alias_norm, ' ', '') = n.n
      or (length(n.n) >= 5 and abs(length(a.alias_norm) - length(n.n)) <= 1 and levenshtein(a.alias_norm, n.n) <= 1)
      or (length(n.sk) >= 3 and a.sk = n.sk)
)
-- (a name spelled exactly as one pourashava is that one: "Nabiganj Pourashova" is not Habiganj too)
select m.rid, array_agg(distinct m.place_id order by m.place_id) as pourashavas, bool_and(m.outlined) as all_outlined
  from m
 where m.exact or not exists (select 1 from m e where e.rid = m.rid and e.exact)
 group by m.rid;
alter table bld.pin_pourashava add primary key (rid);

create table bld.wl_point_flag as
with p as (
  select w.kind, w.record_id, w.place_seq, w.evidence, w.union_area_id, w.upazila_area_id, w.district_area_id,
         w.lon, w.lat, st_setsrid(st_point(w.lon, w.lat), 4326) as pt,
         round(w.lon::numeric, 5) as x, round(w.lat::numeric, 5) as y,
         coalesce(m.root_id, w.kind || ':' || w.record_id) as root_id,
         rd.rid, rd.unions, rd.union_runs, rd.upazilas, rd.unions_here, rd.upazilas_here, rd.upazilas_named, pt0.pin_district, w.origin,
         coalesce(case when cardinality(rd.unions) = 1 then rd.unions[1] end, w.union_area_id, wu.union_id,
                  case when coalesce(cardinality(rd.unions), 0) = 0 and cardinality(fz.unions) = 1 then fz.unions[1] end) as text_union,
         -- the union to test the pin against: DeshMap's one union, else (no union read by DeshMap)
         -- the warehouse's
         case when cardinality(rd.unions) = 1 then rd.unions[1]
              when coalesce(cardinality(rd.unions), 0) = 0 then wu.union_id end as far_union_id,
         case when cardinality(rd.upazilas) = 1 then rd.upazilas[1] end as text_upazila,
         -- the unions named in a spelling neither reading knows (bld.pin_union_fuzzy), when
         -- neither found one
         case when coalesce(cardinality(rd.unions), 0) = 0 and wu.union_id is null then fz.unions end as fuzzy_unions,
         -- the pourashavas the text names (bld.pin_pourashava), when all have an outline, and the
         -- unions either reading or the loose one found
         case when ppo.all_outlined then ppo.pourashavas end as pourashavas,
         array_remove(coalesce(rd.unions, '{}') || coalesce(fz.unions, '{}') || wu.union_id, null) as any_unions
    from bld.wl w
    left join bld.member m
      on m.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
    left join bld.pin_read rd on rd.rid = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
    left join bld.pin_text pt0 on pt0.rid = rd.rid
    left join bld.wl_union_named wu on wu.kind = w.kind and wu.record_no = w.record_no
    left join bld.pin_union_fuzzy fz on fz.rid = rd.rid
    left join bld.pin_pourashava ppo on ppo.rid = rd.rid
   where w.precision = 'point' and w.lat is not null and w.lon is not null
), shared as (
  select x, y from p group by x, y
  having count(distinct root_id) >= 2 and count(distinct text_union) >= 2
), centre as (
  select distinct on (p.kind, p.record_id, p.place_seq) p.kind, p.record_id, p.place_seq, c.place_id, c.tier
    from p join bld.place_centre c on st_dwithin(p.pt, c.c, 0.0003)
   order by p.kind, p.record_id, p.place_seq,
            case c.tier when 'union' then 1 when 'pourashava' then 2 when 'upazila' then 3 when 'city_corporation' then 3 else 4 end
), far_union as materialized (
  -- (the one union the text names, in the pin's district or the office's: a pin typed into the
  -- next district is contradicted as much as one typed into the next union. Materialized: the
  -- namesake test below is the costly one, and PostgreSQL would otherwise run it before the
  -- distance on every pin with one named union - the build of 10 Dec 2026 spent 20 minutes here)
  select p.kind, p.record_id, p.place_seq, p.union_runs, pl.place_id, pl.tier
    from p join pub_next.place pl on pl.place_id = p.far_union_id
   where pl.geom is not null and not st_dwithin(p.pt, pl.geom, 0.02)
), far_upazila as materialized (
  -- a pair DeshMap read itself (method 0) whose text names no union but one upazila by name
  select p.kind, p.record_id, p.place_seq, p.rid, p.pt, pl.place_id, pl.tier
    from p join pub_next.place pl on pl.place_id = p.upazilas_named[1]
   where p.origin = 'title_gps' and coalesce(cardinality(p.unions), 0) = 0 and cardinality(p.upazilas_named) = 1
     and pl.geom is not null and not st_dwithin(p.pt, pl.geom, 0.02)
), far_fuzzy as materialized (
  -- no union read, but the text names a union in a spelling only the loose reading matches
  -- (bld.pin_union_fuzzy), and none of the unions it matches lies within about 2 km of the pin:
  -- the one union it matches (P3), else their one upazila (P4), else the pin's district (P5)
  select p.kind, p.record_id, p.place_seq,
         case when cardinality(p.fuzzy_unions) = 1 then p.fuzzy_unions[1]
              when (select count(distinct up.upazila_id) from bld.place_up up where up.place_id = any (p.fuzzy_unions)) = 1
                then (select min(up.upazila_id) from bld.place_up up where up.place_id = any (p.fuzzy_unions))
              else coalesce(p.pin_district, p.district_area_id) end as place_id
    from p
   where cardinality(p.fuzzy_unions) > 0
     and not exists (select 1 from pub_next.place u where u.place_id = any (p.fuzzy_unions)
                      and (u.geom is null or st_dwithin(p.pt, u.geom, 0.02)))
), far_pourashava as materialized (
  -- the text names a pourashava and the pin lies more than about 2 km from every pourashava it
  -- matches, and not within 2 km of a union the text names ("X Union, near Y Pourashava"): the one
  -- pourashava (P4), else their one upazila (P4), else the pin's district (P5)
  select p.kind, p.record_id, p.place_seq,
         case when cardinality(p.pourashavas) = 1 then p.pourashavas[1]
              when (select count(distinct up.upazila_id) from bld.place_up up where up.place_id = any (p.pourashavas)) = 1
                then (select min(up.upazila_id) from bld.place_up up where up.place_id = any (p.pourashavas))
              else coalesce(p.pin_district, p.district_area_id) end as place_id
    from p
   where cardinality(p.pourashavas) > 0
     and not exists (select 1 from pub_next.place u where u.place_id = any (p.pourashavas) and st_dwithin(p.pt, u.geom, 0.02))
     and not exists (select 1 from pub_next.place u where u.place_id = any (p.any_unions) and u.geom is not null and st_dwithin(p.pt, u.geom, 0.02))
     -- (nor when the text names the union the pin lies in: "Paschim Gohira … Union Raozan
     -- Pourashava" pinned in Gahira, "… Union Lama Pourashava" in Lama union, the town's namesake -
     -- the pin is a place the text names; 17 of 268 on 12 Dec 2026)
     and not exists (select 1 from bld.wl_point_sub s join bld.pin_hit h on h.rid = p.rid and h.place_id = s.place_id
                      where s.kind = p.kind and s.record_id = p.record_id and s.place_seq = p.place_seq)
), far0 as (
  select p.kind, p.record_id, p.place_seq, p.place_id, p.tier, 'point_far_from_named_place' as why
    from far_union p
   where -- the pin lies in a namesake union of another upazila: the pin is not contradicted
     not exists (
       select 1 from bld.wl_point_sub s
         join bld.place_up su on su.place_id = s.place_id
         join bld.place_up nu on nu.place_id = p.place_id
         join pub_next.place_alias a on a.place_id = s.place_id and coalesce(a.source, '') <> 'acronym'
         -- (the names the text gives: DeshMap's reading, else - a union only the warehouse read -
         -- the named union's own spellings)
         cross join unnest(coalesce(p.union_runs, (select array_agg(b.alias_norm) from pub_next.place_alias b
                                                    where b.place_id = p.place_id and coalesce(b.source, '') <> 'acronym'))) r(run)
        where s.kind = p.kind and s.record_id = p.record_id and s.place_seq = p.place_seq
          and s.place_id <> p.place_id and su.upazila_id is distinct from nu.upazila_id
          and (a.alias_norm = r.run
               or (abs(length(a.alias_norm) - length(r.run)) <= 1 and levenshtein(a.alias_norm, r.run) <= 1)
               or (length(public.dm_skel(r.run)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(r.run))))
  union all
  select p.kind, p.record_id, p.place_seq, p.place_id, pl.tier, 'point_far_from_named_place'
    from far_fuzzy p join pub_next.place pl using (place_id)
  union all
  select p.kind, p.record_id, p.place_seq, p.place_id, pl.tier, 'point_far_from_named_pourashava'
    from far_pourashava p join pub_next.place pl using (place_id)
  union all
  select p.kind, p.record_id, p.place_seq, p.place_id, p.tier, 'point_far_from_named_upazila'
    from far_upazila p
   where -- nor near another upazila the text names as a bare word: "… Bhitorband Union … [Nageswari]"
     -- with "Chilmari Upazila" on the award page is pinned 95 m from Bhitarband, Nageswari (C-708896)
     not exists (select 1 from bld.pin_hit h join pub_next.place u on u.place_id = h.place_id
                      where h.rid = p.rid and h.tier in ('upazila', 'city_corporation') and not h.district_name
                        and u.geom is not null and st_dwithin(p.pt, u.geom, 0.02))
), far as (
  -- (a pin far from a union the loose reading matched and from the one upazila the text names:
  -- the union's test first, then the pourashava's)
  select distinct on (kind, record_id, place_seq) * from far0
   order by kind, record_id, place_seq, (why = 'point_far_from_named_place') desc, (why = 'point_far_from_named_pourashava') desc
)
select p.kind, p.record_id, p.place_seq,
       case when s.x is not null then 'shared_point'
            when c.place_id is not null then 'point_on_place_centre'
            when f.place_id is not null then f.why
            else 'coarse_point' end as flag,
       case when s.x is not null then
              case when p.text_union is not null then 3
                   when p.evidence = 'gps_confirmed' and p.upazila_area_id is not null then 4
                   when p.text_upazila is not null then 4 else 5 end
            when c.place_id is not null then case c.tier when 'union' then 3 when 'district' then 5 else 4 end
            when f.place_id is not null then case f.tier when 'union' then 3 when 'district' then 5 else 4 end
       end::smallint as precision,
       case when s.x is not null then
              coalesce(p.text_union, case when p.evidence = 'gps_confirmed' then p.upazila_area_id end,
                       p.text_upazila, p.pin_district, p.district_area_id)
            when c.place_id is not null then c.place_id
            when f.place_id is not null then f.place_id
       end as place_id
  from p
  left join shared s using (x, y)
  left join centre c using (kind, record_id, place_seq)
  left join far f using (kind, record_id, place_seq)
 where s.x is not null or c.place_id is not null or f.place_id is not null
    -- either coordinate typed to 2 decimals: "22.39, 91.81234" is still only good to about 1 km
    -- north-south (independent check of L1, 10 Dec 2026: C-227204, C-944701 were drawn as exact)
    or p.lon::numeric = round(p.lon::numeric, 2) or p.lat::numeric = round(p.lat::numeric, 2);
alter table bld.wl_point_flag add primary key (kind, record_id, place_seq);

-- A coordinate refused for one record is refused for the work (second independent check of the
-- stage-1 fixes, 12 Dec 2026): the warehouse read the union of a contract, whose pin was then
-- refused as more than 2 km from it, while the plan of the same work, with the same title and the
-- same pair, was drawn as exact - 11 works, up to 20 km off, the page saying "Exact place" beside
-- "the coordinates are not shown". Every other pin of the same work within about 20 m of a
-- refused one is refused too (point_refused_in_work), at the place the refusal gave.
insert into bld.wl_point_flag
select distinct on (a.kind, a.record_id, a.place_seq) a.kind, a.record_id, a.place_seq, 'point_refused_in_work', f.precision, f.place_id
  from (select w.kind, w.record_id, w.place_seq, w.lat, w.lon,
               coalesce(m.root_id, w.kind || ':' || w.record_id) as root_id
          from bld.wl w
          left join bld.member m on m.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
         where w.precision = 'point' and w.lat is not null and w.lon is not null) a
  join (select f.*, w.lat, w.lon, coalesce(m.root_id, w.kind || ':' || w.record_id) as root_id
          from bld.wl_point_flag f
          join bld.wl w on w.kind = f.kind and w.record_id = f.record_id and w.place_seq = f.place_seq
          left join bld.member m on m.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
         where f.flag in ('point_far_from_named_place', 'point_far_from_named_upazila', 'point_far_from_named_pourashava')) f
    on f.root_id = a.root_id and (f.kind, f.record_id) <> (a.kind, a.record_id)
   and abs(f.lat - a.lat) < 0.0002 and abs(f.lon - a.lon) < 0.0002
 where not exists (select 1 from bld.wl_point_flag x where x.kind = a.kind and x.record_id = a.record_id and x.place_seq = a.place_seq)
 order by a.kind, a.record_id, a.place_seq, f.precision, f.place_id;

-- Road codes that cover a road network, not a road (third independent check, 9 Dec 2026: code
-- 506034050, a "Village Road A" of 119 pieces and 174 km over five upazilas, was drawn as "on
-- this road"): a code of 10 or more separate pieces, or a line longer than 20 km when the title
-- states no chainage or a stretch under a tenth of it. The record stays at its upazila (P4),
-- evidence road_network, road_code kept.
create table bld.wl_road_flag as
select w.kind, w.record_id, w.place_seq
  from src.work_location w
  join pub_next.road r on r.road_code = w.road_code
  join pub_next.record rec on rec.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
 where w.precision = 'road' and w.road_in_map
   and (r.n_parts >= 10
        or (r.length_m > 20000 and (etl.stated_length_m(rec.title_en) is null or r.length_m > 10 * etl.stated_length_m(rec.title_en))));
alter table bld.wl_road_flag add primary key (kind, record_id, place_seq);

-- Does LGED's road map name the road the record names? (independent check of L1, 10 Dec 2026)
-- The warehouse links a record's road code to the lines of src.lged_road_segments, and that link
-- is unreliable: of 40 drawn lines whose map road has a name, 8-10 named the road the title names;
-- the rest were another road of the same upazila ("Milon Bazar R & H-Katiherhat GC" drawn as
-- "Pirganj hat G.C (Chowrasta)-Polly Biddut More"). A line is drawn ("on this road", P2) only
-- when the map's name agrees with the record's text (etl.road_name_agrees: two of its ends named
-- in the text). Otherwise the record stays at its upazila (P4), road_code kept: evidence
-- road_name_differs (the map names another road) or road_name_unchecked (the map's road has no
-- name to check). docs/DATA.md "Location"; docs/LOCATE.md method 1.
create table bld.wl_road_name as
select w.kind, w.record_id, w.place_seq,
       -- (in a title of several items, the items that cite the code: third check of L1)
       etl.road_name_agrees(r.name, etl.road_item_text(concat_ws(' . ', rec.title_en, rec.title_bn, rec.description), w.road_code)) as agrees
  from src.work_location w
  join pub_next.road r on r.road_code = w.road_code
  join pub_next.record rec on rec.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
 where w.precision = 'road' and w.road_in_map;
alter table bld.wl_road_name add primary key (kind, record_id, place_seq);

-- Places read from the record's text whose name is not in the text (independent check, 9 Dec
-- 2026): the warehouse read "Mirpur" (Dhaka, Kushtia) as Meherpur district, 11,886 rows, and
-- "Mirpur Thana, Dhaka" as Meherpur Sadar upazila. For a text-read row (evidence
-- district_in_text, named_district, lot_district, named_upazila, upazila_in_text, lot_location)
-- outside the office's district, the place must be named in the record's text (title,
-- description, package text, lot location and identification, award-page location): one of its
-- aliases as words, or a spelling close to one - inside a joined word ("meherpurpabna"), one
-- letter off, the same consonant skeleton (dm_skel: "borkol" = Barkal), or two letters off (three
-- for names of 9+ letters) - but a word that is itself the exact name of a place outside that
-- district is that place, not a misspelling ("mirpur" is not "meherpur"). A row that fails
-- is not used (P6, evidence place_name_not_in_text). Measured on 9 Dec 2026: 11,886 of
-- 82,081 district_in_text rows fail, 11,878 of them Meherpur.
-- A place name used as a material grade does not name the place (fourth independent check, 9 Dec
-- 2026): "Sylhet sand" (coarse sand of a stated fineness, used all over the country) put 170
-- works from offices in other districts into Sylhet district; it is taken out of the text first.
-- So is a road's name made of the places it joins, and a quoted project name (review round 4, 10
-- Dec 2026; etl.strip_road_names): "…-Chattogram-Cox's Bazar-Teknaf National Highway (N-1)" put
-- 268 works of road divisions in Cumilla, Chattogram, Dhaka and Feni into Teknaf (Tk 1,307 crore).

create table bld.wl_text_cand as
select w.kind, w.record_id, w.place_seq,
       case when w.precision = 'district' then w.district_area_id else w.upazila_area_id end as place_id,
       case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no as rid
  from src.work_location w
 where w.evidence in ('district_in_text', 'named_district', 'lot_district', 'named_upazila', 'upazila_in_text', 'lot_location')
   and w.precision in ('district', 'upazila')
   and w.district_area_id is distinct from w.office_district_area_id;
create index on bld.wl_text_cand (rid);

create table bld.wl_text as
select rid, ' ' || public.dm_norm(etl.strip_road_names(raw)) || ' ' as txt,
       ' ' || public.dm_norm(concat_ws(' ', raw, project_name)) || ' ' as txt_full
  from (select r.record_id as rid, r.project_name,
               -- not the project's name: it lists all of a project's sites ("Establishment of Jetties
               -- … at Mirsarai & Sandwip …, Subrang-Jaliar Dwip at Teknaf …"), not this package's
               regexp_replace(concat_ws(' ', r.title_en, r.title_bn, r.description,
                 r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots', r.detail ->> 'package_name',
                 r.detail ->> 'contract_description', r.detail ->> 'ref_title', r.detail ->> 'work_location',
                 (select string_agg(concat_ws(' ', l.location, l.identification), ' ') from src.egp_tender_lot l
                   where l.tender_id = r.tender_id)), etl.material_grade_re(), ' ', 'gi') as raw
          from pub_next.record r
         where r.record_id in (select rid from bld.wl_text_cand)) x;
alter table bld.wl_text add primary key (rid);

create table bld.wl_text_unconfirmed as
select c.*, t.txt, coalesce(pl.district_id, c.place_id) as cand_district
  from bld.wl_text_cand c join bld.wl_text t using (rid)
  left join pub_next.place pl on pl.place_id = c.place_id
 where not exists (select 1 from pub_next.place_alias a
                    where a.place_id = c.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 3
                      and t.txt like '% ' || a.alias_norm || ' %');

-- the words and word pairs (spaced and joined) of those texts
create table bld.wl_text_token as
select u.kind, u.record_id, u.place_seq, u.place_id, u.cand_district, x.tok
  from bld.wl_text_unconfirmed u, lateral (
    with w as (select w, lead(w) over (order by i) as w2
                 from unnest(string_to_array(btrim(u.txt), ' ')) with ordinality q(w, i))
    select w as tok from w where length(w) >= 4
    union select regexp_replace(w, '[0-9]+', '', 'g') from w where w ~ '[0-9]' and length(regexp_replace(w, '[0-9]+', '', 'g')) >= 4
    union select w || ' ' || w2 from w where w2 is not null
    union select w || w2 from w where w2 is not null
  ) x;

create table bld.wl_unnamed as
select u.kind, u.record_id, u.place_seq
  from bld.wl_text_unconfirmed u
 where not exists (
   select 1 from bld.wl_text_token t
     join pub_next.place_alias a on a.place_id = t.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 4
    where t.kind = u.kind and t.record_id = u.record_id and t.place_seq = u.place_seq
      and ((length(a.alias_norm) >= 6 and position(a.alias_norm in t.tok) > 0)
           -- (the length test first: it is cheap and halves the time)
           or (abs(length(t.tok) - length(a.alias_norm)) <= 3
               and (levenshtein(t.tok, a.alias_norm) <= 1
                    or ((levenshtein(t.tok, a.alias_norm) <= case when length(a.alias_norm) >= 9 then 3 when length(a.alias_norm) >= 7 then 2 else 1 end
                         or (length(public.dm_skel(t.tok)) >= 3 and public.dm_skel(t.tok) = public.dm_skel(a.alias_norm)))
                        and not exists (select 1 from bld.alias_cur o
                                         where o.alias_norm = t.tok and o.place_id <> t.place_id and o.district_id <> t.cand_district))))));
alter table bld.wl_unnamed add primary key (kind, record_id, place_seq);

-- which of them the full text does name, but only as an end of a road's name or inside a quoted
-- project name (evidence place_name_only_in_road_name; step 40 falls back to the office's district)
alter table bld.wl_unnamed add column in_road_name bool not null default false;
update bld.wl_unnamed u set in_road_name = true
  from bld.wl_text_unconfirmed c join bld.wl_text t using (rid)
 where c.kind = u.kind and c.record_id = u.record_id and c.place_seq = u.place_seq
   and exists (select 1 from pub_next.place_alias a
                where a.place_id = c.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 3
                  and t.txt_full like '% ' || a.alias_norm || ' %');

insert into bld.record_place
select case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no,
       case
         when un.record_id is not null then 6
         when w.precision = 'point' and fl.flag = 'coarse_point' then
           case when pt.tier = 'union' then 3 when pt.tier is not null then 4 when w.union_area_id is not null then 3 else 4 end
         when w.precision = 'point' and fl.flag is not null then fl.precision
         else case w.precision
         when 'point' then 1
         when 'road' then case when r.road_code is not null and (not r.scattered or rg.geom is not null) and rf.record_id is null
                                    and rn.agrees then 2 else 4 end
         when 'union' then 3
         when 'upazila' then 4 when 'city_corporation' then 4
         when 'district' then 5
         else 6 end end,
       case
         when un.record_id is not null then null
         when w.precision = 'point' and fl.flag = 'coarse_point' then coalesce(pp.place_id, w.union_area_id, w.upazila_area_id, w.area_id)
         when w.precision = 'point' and fl.flag is not null then coalesce(fl.place_id, w.upazila_area_id, pu.place_id, w.area_id)
         else case w.precision
         when 'point' then coalesce(pn.place_id, pp.place_id, w.area_id)
         when 'road' then w.upazila_area_id
         when 'union' then w.union_area_id
         when 'upazila' then w.upazila_area_id
         when 'city_corporation' then w.area_id
         when 'district' then w.district_area_id end end,
       case when un.record_id is not null or fl.flag is not null then null
            else case w.precision
         when 'point' then st_setsrid(st_point(w.lon, w.lat), 4326)
         when 'road' then case when rf.record_id is not null or rn.agrees is not true then null when r.scattered then rg.geom else r.geom end end end,
       case when w.precision = 'road' and un.record_id is null then w.road_code end,
       case when un.in_road_name then 'place_name_only_in_road_name'
            when un.record_id is not null then 'place_name_not_in_text'
            when w.precision = 'point' and fl.flag is not null then fl.flag
            when w.precision = 'point' and pn.place_id is not null then 'pin_union_from_text'
            when w.precision = 'road' and r.scattered and rg.geom is null then 'road_code_scattered_outside_upazila'
            when w.precision = 'road' and rf.record_id is not null then 'road_network'
            when w.precision = 'road' and r.road_code is not null and rn.agrees is false then 'road_name_differs'
            when w.precision = 'road' and r.road_code is not null and rn.agrees is null then 'road_name_unchecked'
            else w.evidence end,
       w.confidence, case when w.origin = 'title_gps' then 'title_gps' else 'warehouse' end,
       w.differs_from_office, w.office_district_area_id, w.conflict,
       case when w.origin = 'title_gps' then 'typed_coords' end,
       null, case when w.origin = 'title_gps' then 'public_record' end,
       case when w.origin = 'title_gps' then 'site' end, null,
       case when w.origin = 'title_gps' then jsonb_build_object(
         'method', 'typed_coords', 'form', w.form, 'field', w.field, 'pair', w.place_seq - 100, 'pairs', w.n_pairs,
         'not_drawn', case when un.record_id is not null then null else fl.flag end) end,
       null
  from bld.wl w
  left join bld.wl_point_place pp on pp.kind = w.kind and pp.record_id = w.record_id and pp.place_seq = w.place_seq
  left join bld.wl_point_named pn on w.precision = 'point' and pn.kind = w.kind and pn.record_id = w.record_id and pn.place_seq = w.place_seq
  left join pub_next.road r on w.precision = 'road' and w.road_in_map and r.road_code = w.road_code
  -- A road code the source reused far apart: keep only the pieces in the upazila the record names.
  left join bld.scattered_road_part rg on rg.road_code = w.road_code and rg.upazila_id = w.upazila_area_id
  left join bld.wl_point_flag fl on w.precision = 'point' and fl.kind = w.kind and fl.record_id = w.record_id and fl.place_seq = w.place_seq
  left join pub_next.place pt on pt.place_id = pp.place_id
  left join bld.wl_point_up pu on pu.kind = w.kind and pu.record_id = w.record_id and pu.place_seq = w.place_seq
  left join bld.wl_unnamed un on un.kind = w.kind and un.record_id = w.record_id and un.place_seq = w.place_seq
  left join bld.wl_road_flag rf on w.precision = 'road' and rf.kind = w.kind and rf.record_id = w.record_id and rf.place_seq = w.place_seq
  left join bld.wl_road_name rn on w.precision = 'road' and rn.kind = w.kind and rn.record_id = w.record_id and rn.place_seq = w.place_seq
 where w.kind in ('contract', 'tender', 'plan_package');

-- portal works: the portal's union (hostname alias, else BBS code, else the union name in the
-- host inside the portal's upazila), else the portal's upazila ------------------------------------
create table bld.portal_place as
with hosts as (
  select distinct w.host, w.level from bld.local_work w
), by_alias as (
  select h.host, a.area_id
    from hosts h join src.area_alias a on a.source = 'hostname' and a.alias_norm = lower(h.host)
), npo as (
  select h.host, h.level, po.division_bbs, po.district_bbs, po.upazila_bbs, po.union_bbs
    from hosts h join src.national_portal_office po on po.subdomain = h.host
), by_code as (
  select n.host, p.place_id as area_id
    from npo n join pub_next.place p
      on p.pcode = 'BD' || n.division_bbs || n.district_bbs || n.upazila_bbs || n.union_bbs and p.tier = 'union'
   where n.level = 'union' and n.union_bbs is not null
), upz as (
  select n.host, p.place_id as upazila_id
    from npo n join pub_next.place p
      on p.pcode = 'BD' || n.division_bbs || n.district_bbs || n.upazila_bbs and p.tier = 'upazila'
), by_name as (
  select u.host, min(un.place_id) as area_id
    from upz u
    join pub_next.place un on un.parent_id = u.upazila_id and un.tier = 'union'
    join pub_next.place_alias a on a.place_id = un.place_id
   where a.alias_norm = public.dm_norm(regexp_replace(split_part(u.host, '.', 1), 'up$', ''))
   group by u.host having count(distinct un.place_id) = 1
), host_parts as (
  -- "panchgaonup.moulvibazar.gov.bd", "3nopaharpurup.naogaon.gov.bd", "chougachhaup5.jessore.gov.bd":
  -- the district is the label before gov.bd, the council's name the first label
  select h.host, h.level,
         public.dm_norm(substring(h.host from '\.([a-z]+)\.gov\.bd$')) as district_label,
         public.dm_norm(regexp_replace(regexp_replace(split_part(h.host, '.', 1), '^[0-9]+no', ''), '(up|upazila)?[0-9]*$', '')) as name_label
    from hosts h
), host_district as (
  select hp.host, min(a.place_id) as district_id
    from host_parts hp join pub_next.place_alias a on a.alias_norm = hp.district_label and a.tier = 'district'
   group by hp.host having count(distinct a.place_id) = 1
), by_district_name as (
  -- the council's name inside the host's district (2,374 portal works were unplaced on 9 Dec 2026:
  -- the portal list's BBS codes for them do not meet a place)
  select hd.host, min(p.place_id) as area_id
    from host_district hd join host_parts hp using (host)
    join pub_next.place p on p.district_id = hd.district_id and p.status = 'current'
     and p.tier = case when hp.level = 'union' then 'union' else 'upazila' end
    join pub_next.place_alias a on a.place_id = p.place_id and a.alias_norm = hp.name_label
   where length(hp.name_label) >= 3
   group by hd.host having count(distinct p.place_id) = 1
)
select h.host, h.level,
       coalesce(ba.area_id, bc.area_id, bn.area_id, u.upazila_id, dn.area_id, hd.district_id) as place_id,
       case when ba.area_id is not null then 'portal_hostname'
            when bc.area_id is not null then 'portal_bbs_code'
            when bn.area_id is not null then 'portal_host_union_name'
            when u.upazila_id is not null then 'portal_upazila'
            when dn.area_id is not null then 'portal_host_name_in_district'
            when hd.district_id is not null then 'portal_host_district' end as evidence
  from hosts h
  left join by_alias ba on ba.host = h.host
  left join by_code bc on bc.host = h.host
  left join by_name bn on bn.host = h.host
  left join upz u on u.host = h.host
  left join by_district_name dn on dn.host = h.host
  left join host_district hd on hd.host = h.host;

insert into bld.record_place
select w.record_id,
       case when pp.place_id is null then 6 when pl.tier in ('union') then 3 when pl.tier = 'district' then 5 else 4 end,
       pp.place_id, null, null, coalesce(pp.evidence, 'portal_unknown'),
       case when pp.evidence in ('portal_hostname', 'portal_bbs_code') then 'high'
            when pp.evidence is not null then 'medium' end,
       'portal', null, up.district_id, null
  from bld.local_work w
  left join bld.portal_place pp on pp.host = w.host
  left join pub_next.place pl on pl.place_id = pp.place_id
  left join bld.place_up up on up.place_id = pp.place_id;

-- ADP projects (review round 8, 10 Dec 2026): the district field is the one district printed for
-- a project, often only the first or main one of several its title names. "পার্বত্য চট্টগ্রাম পল্লী
-- অবকাঠামো উন্নয়ন" (the Hill Tracts) was placed in Chattogram District, a Feni road in Dhaka, a
-- Tk 1,563 crore Elenga-Hatikamrul-Rangpur highway only in Rangpur, "(খুলনা বিভাগ)" in Khulna
-- District. A project is placed by the places its title names, read here:
--   * the Hill Tracts ("পার্বত্য চট্টগ্রাম", "তিন পার্বত্য জেলা", "Chittagong Hill Tracts") -> Rangamati,
--     Khagrachhari, Bandarban;
--   * a division ("খুলনা বিভাগ", "(ঢাকা-ময়মনসিংহ বিভাগ)", "চট্টগ্রাম, খুলনা … এবং রংপুর বিভাগে", "Sylhet
--     Division"; not "বিভাগীয় শহরে", the division's city, nor "সড়ক বিভাগ", a road office) -> its
--     districts, less those the title leaves out ("রাজশাহী বিভাগ (সিরাজগঞ্জ ব্যতীত)");
--   * a greater district ("বৃহত্তর পাবনা ও বগুড়া জেলার") -> the districts made from it in 1984;
--   * districts by name ("লক্ষীপুর, নোয়াখালী ও ফেনী জেলা", "চট্টগ্রামের মিরসরাই"), an upazila or
--     pourashava followed by its tier word ("বাউফল উপজেলার") or a place of a road named by its ends
--     ("এলেঙ্গা-হাটিকামরুল-রংপুর মহাসড়ক") -> their districts. A road's other name in brackets
--     ("(ঢাকা-চট্টগ্রাম পুরাতন মহাসড়ক)") is not where the work is.
-- A region ("রংপুর অঞ্চলে", "(ঢাকা জোন)", "উত্তরাঞ্চল", "উপকূলীয়") is wider than any district and has
-- no outline: a project that names only a region is not placed (P6), and the page quotes the
-- printed district. A title that names no place keeps the printed district (P5, 'project_district').
-- The printed district is kept beside the title's places only when the title names it too.

drop table if exists bld.g_district_name, bld.g_text, bld.g_hit, bld.g_place;

-- the names of districts and divisions as matched: dm_norm'd aliases ("nawabganj" is also two
-- upazilas, not taken)
create table bld.g_district_name as
select a.place_id as district_id, p.parent_id as division_id, a.alias_norm as name
  from pub_next.place_alias a join pub_next.place p on p.place_id = a.place_id and p.tier = 'district'
 where a.tier = 'district' and length(a.alias_norm) >= 3 and a.alias_norm not in ('nawabganj', 'নবাবগঞ্জ');

-- Bangla endings a place name takes in a title ("চট্টগ্রামের", "খুলনায়", "ঢাকাস্থ")
create temporary table g_sfx_list as
select public.dm_norm(s) as sfx from unnest(array['ের', 'র', 'য়', 'এর', 'এ', 'ে', 'তে', 'স্থ', 'স্থিত', 'কে']) s;
create temporary table g_sfx as
select '(?:' || string_agg(sfx, '|' order by length(sfx) desc) || ')?' as re from g_sfx_list;

-- raw: the title without a road's other name in brackets ("(ঢাকা-চট্টগ্রাম পুরাতন মহাসড়ক)") or a
-- highway's name before the section the project is on ("ঢাকা-চট্টগ্রাম জাতীয় মহাসড়ক (এন-১)
-- (দাউদকান্দি-চট্টগ্রাম অংশ)"); nt: the same, dm_norm'd, between spaces
-- Round 2, R1: the same reading places the ADP projects of the books (A-), the ECNEC approvals (E-)
-- and the agency list projects (AP-) that have a work of their own (12_sources.sql); joined to a
-- gov_projects project, they leave its places to it. An ADP code's printed district is the
-- engine's registry's.
create table bld.g_text as
with t as (
  select 'G-' || g.id as record_id, g.district, concat_ws(' ', g.title_bn, g.title) as title
    from src.gov_projects g
  union all
  select x.record_id, pm.district, concat_ws(' ', x.title_bn, x.title_en)
    from bld.x_record x
    join bld.member m using (record_id)
    left join src.project_master pm on x.kind = 'adp_project' and pm.code = x.project_code
   where x.kind in ('adp_project', 'ecnec_approval', 'agency_project')
     and exists (select 1 from bld.x_record r where r.record_id = m.root_id)
)
select t.record_id, d0.place_id as printed_id, null::text as nt,
       regexp_replace(regexp_replace(normalize(t.title, NFC),
         '\([^()]*(?:মহাস(?:\u09DC|\u09A1\u09BC)ক|highway)[^()]*\)', ' ', 'gi'),
         '[^\s(),।]+(?:-[^\s(),।]+)+\s+(?:জাতী(?:\u09DF|\u09AF\u09BC)\s+)?মহাস(?:\u09DC|\u09A1\u09BC)ক(?:\s*\([^()]*\))?\s*(?=\([^()]*অংশ\))', ' ', 'g') as raw
  from t
  left join lateral (
    select min(a.place_id) as place_id from pub_next.place_alias a
     where a.alias_norm = public.dm_norm(t.district) and a.tier = 'district'
    having count(distinct a.place_id) = 1) d0 on true;
update bld.g_text set nt = ' ' || public.dm_norm(raw) || ' ';

create table bld.g_hit (record_id text, district_id text, kind text, name text);

-- the Hill Tracts
insert into bld.g_hit
select t.record_id, d.place_id, 'project_hill_tracts', null
  from bld.g_text t cross join pub_next.place d
 where d.place_id in ('D-17', 'D-14', 'D-7')
   and t.nt ~ ('(' || public.dm_norm('পার্বত্য চট্টগ্রাম') || '|' || public.dm_norm('তিন পার্বত্য') || '|' || public.dm_norm('পার্বত্য জেলাসমূহ')
               || '|' || public.dm_norm('পার্বত্য অঞ্চল') || '|chitagong hil tracts|chatogram hil tracts| cht )');
update bld.g_text set nt = regexp_replace(nt, public.dm_norm('পার্বত্য চট্টগ্রাম') || '|chitagong hil tracts|chatogram hil tracts', ' ', 'g');

-- The title's words, and each one or two words with and without an ending, with the word after
-- them: names are looked up by equality (a regular expression per name and title took minutes).
create or replace function pg_temp.g_words() returns void language plpgsql as $f$
begin
  drop table if exists g_word, g_cand;
  create temporary table g_word as
  select t.record_id, w.i, w.word,
         lead(w.word) over (partition by t.record_id order by w.i) as next1,
         lead(w.word, 2) over (partition by t.record_id order by w.i) as next2
    from bld.g_text t, regexp_split_to_table(btrim(t.nt), ' ') with ordinality w(word, i);
  create temporary table g_cand as
  select record_id, i, c.cand, c.after
    from g_word,
         lateral (select word as cand, next1 as after
                  union all select word || ' ' || next1, next2 where next1 is not null
                  union all select left(word, -length(x.sfx)), next1 from g_sfx_list x where word like '%' || x.sfx and length(word) > length(x.sfx) + 1
                  union all select word || ' ' || left(next1, -length(x.sfx)), next2 from g_sfx_list x
                   where next1 like '%' || x.sfx and length(next1) > length(x.sfx) + 1) c;
  create index on g_cand (cand);
end $f$;
select pg_temp.g_words();

-- districts the title leaves out: "(সিরাজগঞ্জ ব্যতীত)"
create temporary table g_except as
select distinct c.record_id, n.district_id
  from g_cand c join bld.g_district_name n on n.name = c.cand
 where c.after in (public.dm_norm('ব্যতীত'), public.dm_norm('বাদে'), public.dm_norm('ছাড়া'));

-- divisions: a list of division names right before বিভাগ (not বিভাগীয়, the division's city)
with div as (
  select a.place_id as division_id, a.alias_norm as name from pub_next.place_alias a where a.tier = 'division'
), alt as (select string_agg(name, '|' order by length(name) desc) as re from div),
lists as (
  select t.record_id, m[1] as list
    from bld.g_text t cross join alt,
         regexp_matches(t.nt, '((?: (?:' || alt.re || ')(?: (?:' || public.dm_norm('ও') || '|' || public.dm_norm('এবং') || '|and))?)+) (?:'
                        || public.dm_norm('বিভাগ') || '(?:' || public.dm_norm('ের') || '|' || public.dm_norm('ে') || '|' || public.dm_norm('াধীন') || ')?|division|divisions) ', 'g') m
)
insert into bld.g_hit
select distinct l.record_id, d.place_id, 'project_division', null
  from lists l join div on (' ' || l.list || ' ') like ('% ' || div.name || ' %')
  join pub_next.place d on d.parent_id = div.division_id and d.tier = 'district' and d.status = 'current';

-- greater districts (the districts made from each in 1984)
create temporary table g_greater (core text, district_id text);
insert into g_greater values
  ('D-18','D-18'),('D-18','D-20'),('D-18','D-28'),('D-18','D-29'),('D-18','D-25'),('D-18','D-26'),
  ('D-27','D-27'),('D-27','D-22'),('D-27','D-33'),('D-27','D-30'),('D-27','D-23'),
  ('D-19','D-19'),('D-19','D-21'),('D-19','D-24'),('D-19','D-32'),('D-19','D-31'),
  ('D-59','D-59'),('D-59','D-54'),('D-59','D-55'),('D-59','D-56'),('D-59','D-57'),
  ('D-53','D-53'),('D-53','D-60'),('D-53','D-58'),
  ('D-45','D-45'),('D-45','D-46'),
  ('D-51','D-51'),('D-51','D-47'),('D-51','D-48'),('D-51','D-49'),
  ('D-50','D-50'),('D-50','D-52'),
  ('D-40','D-40'),('D-40','D-36'),('D-40','D-42'),
  ('D-37','D-37'),('D-37','D-38'),('D-37','D-41'),('D-37','D-43'),
  ('D-39','D-39'),('D-39','D-35'),('D-39','D-44'),
  ('D-2','D-2'),('D-2','D-3'),('D-2','D-4'),('D-2','D-6'),
  ('D-5','D-5'),('D-5','D-1'),
  ('D-64','D-64'),('D-64','D-62'),('D-64','D-61'),('D-64','D-63'),
  ('D-11','D-11'),('D-11','D-9'),('D-11','D-8'),
  ('D-16','D-16'),('D-16','D-13'),('D-16','D-15'),
  ('D-10','D-10'),('D-10','D-12'),
  ('D-34','D-34');
with alt as (select string_agg(name, '|' order by length(name) desc) as re from bld.g_district_name),
lists as (
  select t.record_id, m[1] as list
    from bld.g_text t cross join alt cross join g_sfx s,
         regexp_matches(t.nt, '(?:' || public.dm_norm('বৃহত্তর') || '|greater)((?: (?:' || alt.re || ')' || s.re || '(?: (?:' || public.dm_norm('ও') || '|' || public.dm_norm('এবং') || '|and))?)+)', 'g') m
)
insert into bld.g_hit
select distinct l.record_id, g.district_id, 'project_greater_district', null
  from lists l cross join g_sfx s
  join bld.g_district_name n on (' ' || l.list || ' ') ~ (' ' || n.name || s.re || ' ')
  join g_greater g on g.core = n.district_id;

-- a region ("রংপুর অঞ্চলে", "(ঢাকা জোন)", "Comilla zone"): not placed on its own; its named district
-- stands beside the title's other places
create temporary table g_region as
select distinct c.record_id, n.district_id
  from g_cand c
  join (select district_id, name from bld.g_district_name
        union all select null, a.alias_norm from pub_next.place_alias a where a.tier = 'division') n on n.name = c.cand
 where c.after ~ ('^(?:' || public.dm_norm('অঞ্চল') || '|' || public.dm_norm('জোন') || '|region|zone)');
insert into g_region
select t.record_id, null from bld.g_text t
 where t.nt ~ ('(' || public.dm_norm('উত্তরাঞ্চল') || '|' || public.dm_norm('দক্ষিণাঞ্চল') || '|' || public.dm_norm('উপকূলীয়') || '|'
               || public.dm_norm('সারাদেশ') || '|' || public.dm_norm('সারা দেশ') || '|' || public.dm_norm('দেশব্যাপী') || '|'
               || public.dm_norm('সমগ্র দেশ') || '|coastal|nationwide|north(?:ern)? region|south(?:ern)? region)');
update bld.g_text t set nt = regexp_replace(t.nt, ' (?:\S+) (?:' || public.dm_norm('অঞ্চল') || '|' || public.dm_norm('জোন') || '|region|zone)\S*', ' ', 'g')
 where exists (select 1 from g_region r where r.record_id = t.record_id and r.district_id is not null);

-- districts by name, outside the phrases above (a division's and a greater district's names are
-- taken out first: "রংপুর বিভাগ" is not Rangpur District alone)
update bld.g_text set nt = regexp_replace(nt, '(?:' || public.dm_norm('বৃহত্তর') || '|greater) \S+', ' ', 'g');
update bld.g_text t set nt = regexp_replace(t.nt, ' \S+ (?:' || public.dm_norm('বিভাগ') || '(?:' || public.dm_norm('ের') || '|' || public.dm_norm('ে') || '|' || public.dm_norm('াধীন') || ')?|division) ', ' ', 'g')
 where exists (select 1 from bld.g_hit h where h.record_id = t.record_id and h.kind = 'project_division');
-- (not a river named like a district: "রাঙ্গামাটি নদীর")
select pg_temp.g_words();
insert into bld.g_hit
select distinct c.record_id, n.district_id, 'project_title_district', n.name
  from g_cand c join bld.g_district_name n on n.name = c.cand
 where coalesce(c.after, '') !~ ('^(?:' || public.dm_norm('নদ') || '|' || public.dm_norm('খাল') || '|river|nadi|nodi)');

-- an upazila or pourashava with its tier word ("বাউফল উপজেলার", "Kulaura Upazila"), or a place of
-- a road named by its ends: a name of one district only
create temporary table g_lower_name as
select a.alias_norm as name, min(up.district_id) as district_id
  from pub_next.place_alias a join bld.place_up up on up.place_id = a.place_id
 where a.tier in ('upazila', 'pourashava', 'city_corporation') and length(a.alias_norm) >= 4
 group by a.alias_norm having count(distinct up.district_id) = 1;
insert into bld.g_hit
select distinct c.record_id, n.district_id, 'project_title_upazila', n.name
  from g_cand c join g_lower_name n on n.name = c.cand
 where c.after ~ ('^(?:' || public.dm_norm('উপজেলা') || '|' || public.dm_norm('পৌরসভা') || '|' || public.dm_norm('থানা') || '|upazila|upazilla|pourashava|paurashava|municipality)');
-- ("কুষ্টিয়া (ত্রিমোহনী)-মেহেরপুর-চুয়াডাঙ্গা-ঝিনাইদহ (আর-৭৪৫) আঞ্চলিক মহাসড়ক": a place's bracket
-- and the road's number may stand between)
with chains as (
  select t.record_id, btrim(regexp_replace(unnest(string_to_array(m[1], '-')), '\([^()]*\)', '', 'g')) as part
    from bld.g_text t,
         regexp_matches(t.raw, '([^\s(),।-]+(?:\s*\([^()]*\))?(?:\s*-\s*[^\s(),।-]+(?:\s*\([^()]*\))?)+)(?:\s*\([^()]*\))*\s+(?:(?:জাতী(?:\u09DF|\u09AF\u09BC)|আঞ্চলিক|জেলা)\s+)?(?:মহাস(?:\u09DC|\u09A1\u09BC)ক|স(?:\u09DC|\u09A1\u09BC)ক|রেলপথ|রেললাইন|অংশ|highway|road|railway|section)', 'gi') m
)
insert into bld.g_hit
select distinct c.record_id, coalesce(n.district_id, d.district_id), 'project_title_road_ends', public.dm_norm(c.part)
  from chains c
  left join g_lower_name n on n.name = public.dm_norm(c.part)
  left join (select name, min(district_id) as district_id from bld.g_district_name group by 1) d on d.name = public.dm_norm(c.part)
 where coalesce(n.district_id, d.district_id) is not null;

delete from bld.g_hit h using g_except e where e.record_id = h.record_id and e.district_id = h.district_id;

-- A district's name that is also an upazila of another district ("শেরপুর" of Bogura, "কিশোরগঞ্জ"
-- of Nilphamari, "ফরিদপুর" of Pabna) is that upazila where the title names another place of its
-- district: "সিরাজগঞ্জ-কাজিপুর-ধুনট-শেরপুর" runs to Sherpur upazila, Bogura.
delete from bld.g_hit h
 where h.kind in ('project_title_district', 'project_title_road_ends')
   and exists (
     select 1 from pub_next.place_alias a join bld.place_up up on up.place_id = a.place_id
      where a.alias_norm = h.name and a.tier = 'upazila' and up.district_id <> h.district_id
        and exists (select 1 from bld.g_hit o where o.record_id = h.record_id and o.district_id = up.district_id))
   and not exists (select 1 from bld.g_hit o where o.record_id = h.record_id and o.district_id = h.district_id and o.name is distinct from h.name);

-- one row per project and district, the most telling kind first
create table bld.g_place as
select distinct on (record_id, district_id) record_id, district_id, kind
  from (
    select record_id, district_id, kind from bld.g_hit
    union all
    -- a region's named district, beside other places of the title
    select r.record_id, r.district_id, 'project_title_region' from g_region r
     where r.district_id is not null and exists (select 1 from bld.g_hit h where h.record_id = r.record_id)
  ) x
 order by record_id, district_id,
          case kind when 'project_title_district' then 1 when 'project_title_upazila' then 2 when 'project_title_road_ends' then 3
                    when 'project_hill_tracts' then 4 when 'project_division' then 5 when 'project_greater_district' then 6 else 7 end;

insert into bld.record_place
select g.record_id, 5, g.district_id, null, null, g.kind, 'medium', 'warehouse', null, null, null
  from bld.g_place g;
insert into bld.record_place
select t.record_id,
       case when t.printed_id is null or w.wider then 6 else 5 end,
       case when w.wider then null else t.printed_id end, null, null,
       case when w.wider then 'project_wider_area' when t.printed_id is null then 'not_stated' else 'project_district' end,
       case when not w.wider and t.printed_id is not null then 'medium' end, 'warehouse', null, null, null
  from bld.g_text t
  cross join lateral (select exists (select 1 from g_region r where r.record_id = t.record_id) as wider) w
 where not exists (select 1 from bld.g_place g where g.record_id = t.record_id);

-- tenders captured after the warehouse's nightly location build have no row yet: not placed
insert into bld.record_place (record_id, precision, source, evidence)
select r.record_id, 6, 'warehouse', 'no_location_yet'
  from pub_next.record r
 where r.kind in ('tender', 'contract', 'plan')
   and not exists (select 1 from bld.record_place rp where rp.record_id = r.record_id);

-- a place that is not current -> its successor (bld.place_cur). A union converted to a
-- pourashava becomes that pourashava, which is P4 like every pourashava.
update bld.record_place rp
   set place_id = c.cur_id,
       precision = case when rp.precision = 3 and s.tier = 'pourashava' then 4 else rp.precision end,
       evidence = case when rp.precision = 3 and s.tier = 'pourashava' then 'union_converted_to_pourashava' else rp.evidence end
  from bld.place_cur c join pub_next.place s on s.place_id = c.cur_id
 where c.place_id = rp.place_id and c.cur_id <> c.place_id;

-- A road line that runs nowhere near the upazila the record names (more than about 2 km from
-- its outline; 923 rows on 9 Dec 2026, up to 35 km away: "Road ID 333325073 … Upazila
-- Kaliakoir" drawn in Kaliganj) is not drawn: either the code or the upazila is wrong, so the
-- record stays at the named upazila (P4). Closer than that is outline noise along a border.
update bld.record_place rp
   set precision = 4, geom = null, evidence = 'road_far_from_named_upazila'
  from pub_next.place p
 where rp.precision = 2 and rp.source = 'warehouse' and p.place_id = rp.place_id
   and p.geom is not null and not st_dwithin(rp.geom, p.geom, 0.02);

-- office district for every e-GP record (the same on all its rows)
update bld.record_place rp set office_district_id = o.office_district_id
  from (select distinct on (kind, record_no) case kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || record_no as record_id,
               office_district_area_id as office_district_id
          from src.work_location order by kind, record_no, place_seq) o
 where o.record_id = rp.record_id and rp.office_district_id is null;

-- records left out of pub_next.record (the e-GP demonstration notice, etl.is_test_notice) have
-- no places either
delete from bld.record_place rp where not exists (select 1 from pub_next.record r where r.record_id = rp.record_id);

create index on bld.record_place (record_id);
analyze bld.record_place;

\echo step 30 record places (before sharpening)
select flag, precision, count(*) as pin_rows from bld.wl_point_flag group by 1, 2
union all select 'road_network', 4, count(*) from bld.wl_road_flag
union all select 'road_name_' || coalesce(agrees::text, 'unchecked'), case when agrees then 2 else 4 end, count(*) from bld.wl_road_name group by 1, 2 order by 1, 2;
select left(record_id, 1) as kind, precision, count(*) as rows, count(distinct record_id) as records,
       count(geom) as with_geom
  from bld.record_place group by 1, 2 order by 1, 2;

-- bld.wl is a view over src.work_location: left in place it would stop the next copy from
-- replacing src.work_location (the nightly copy of 11 Dec 2026 would have failed on it; found
-- by R1). Nothing after this step reads it.
drop view if exists bld.wl;
