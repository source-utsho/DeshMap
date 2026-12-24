-- gz runner, step 2: gz_next.source and gz_next.feature from the raw tables (load.sql) and from
-- DeshMap's own typed pins in pub (docs/LOCATE.md "The gazetteer"). Spatial work happens here, in
-- DeshMap's PostGIS (the warehouse has none). Admin ids are point-in-outline on the current pub.place.
\set ON_ERROR_STOP on
\timing on

-- ---------------------------------------------------------------------------------------------
-- sources and their licences. geometry_publishable: may the coordinates be handed on for reuse
-- (false for ODbL-derived, open decision 1; no bulk file exists since card ND1, the flag is kept). coords_gate: the
-- gate in app.loc_gate that must be on before a pin whose coordinate comes from this source is
-- shown (the HDX LGED layer's licence is unclear: open owner decision 7).
create table gz_next.source (
  source_id text primary key,
  title text not null,
  url text,
  licence text not null,
  licence_url text,
  attribution text,
  snapshot_date date,
  sha256 text,
  n_rows int,
  geometry_publishable bool not null,
  coords_gate text,
  independent_of text[],      -- sources whose points this one may copy (not a second witness)
  note text
);

-- The warehouse keeps every extract it has read (two OSM ones since 16 Dec 2026, which made 'osm'
-- a duplicate key here), so each source row describes the one snapshot its features came from.
-- Features mixing snapshots would be duplicates or stale rows: stop rather than guess.
do $$
begin
  if (select count(distinct snapshot_id) <> 1 or count(*) <> count(snapshot_id) from gz_next.raw_osm)
     or (select count(distinct snapshot_id) <> 1 or count(*) <> count(snapshot_id) from gz_next.raw_lged_edu) then
    raise exception 'gz: OSM or LGED features do not come from exactly one warehouse snapshot';
  end if;
end $$;

insert into gz_next.source
select 'osm', 'OpenStreetMap Bangladesh (Geofabrik extract)', s.url, coalesce(s.licence_id, 'ODbL-1.0'), s.licence_url,
       coalesce(s.attribution, '© OpenStreetMap contributors'), left(s.source_date, 10)::date, s.sha256, null, false, null,
       '{lged_edu}', 'OSM features whose source tag says LGED are not independent of lged_edu'
  from gz_next.raw_snapshot s where s.source_id = 'osm_geofabrik_bangladesh'
   and s.snapshot_id = (select min(snapshot_id) from gz_next.raw_osm);
insert into gz_next.source
select 'lged_edu', 'LGED education facilities (school survey, rows dated 2001-2007, mostly 2006; via HDX)', s.url, coalesce(s.licence_id, 'hdx-other'), s.licence_url,
       s.attribution, left(s.source_date, 10)::date, s.sha256, null, false, 'gazetteer_lged_coords', null,
       'Licence unclear (HDX "Other", legacy HR.info terms unread; LGED states none): loaded, matched and measured; its coordinates are not shown until the owner rules'
  from gz_next.raw_snapshot s where s.source_id = 'hdx_lged_education_facilities'
   and s.snapshot_id = (select min(snapshot_id) from gz_next.raw_lged_edu);
insert into gz_next.source values
  ('banbeis', 'BANBEIS institution list', null, 'public_record', null, 'BANBEIS', null, null, null, true, null, null,
   'Names and thana only, no position: counts look-alike schools in an upazila'),
  ('dghs', 'DGHS facility registry (public facilities)', null, 'public_record', null, 'DGHS', null, null, null, true, null, null,
   'Names, upazila and union only, no position: counts look-alike facilities'),
  ('deshmap_pin', 'Coordinates typed in other government records (DeshMap)', null, 'public_record', null, null, current_date,
   null, null, true, null, null, 'P1 pins whose coordinates were typed in a record and passed every pin check, with the institution its title names');
-- Survey of Bangladesh's NSDI named points (W7; card K2): a second, independent list of where
-- schools, clinics, markets and offices stand. No reuse licence stated, so its coordinates are
-- site-only (never in the open files, src/lib/loc/licence.ts) but need no gate of their own.
insert into gz_next.source
select 'nsdi', 'Survey of Bangladesh NSDI named points (geoportal)', null, 'nsdi-none', null, 'Survey of Bangladesh (NSDI)',
       max(n.source_date), case when count(distinct n.source_sha256) = 1 then min(n.source_sha256) end, null, false, null, null,
       'No reuse licence stated: site-only on the private preview, never in the CC BY file. '
         || count(distinct n.source_sha256) || ' layer file(s); remarks and election offices not copied'
  from gz_next.raw_nsdi n
having count(*) > 0;
-- DGHS's coordinates of its public facilities (W4; card K2d, owner 24 Dec 2026): a third list for
-- health. The registry's profiles state no reuse terms for the positions and the owner gave them for
-- the site, so they are site-only like NSDI's (licence dghs-site, src/lib/loc/licence.ts), no gate.
insert into gz_next.source
select 'dghs_loc', 'DGHS facility coordinates (Facility Registry profiles, public facilities)', null, 'dghs-site', null, 'DGHS',
       max(l.fetched_date), null, null, false, null, null,
       'Site-only (owner, 24 Dec 2026): shown on the site, never handed on. Points given on the profile, '
         || 'inside Bangladesh, of public facilities; the names and kinds are the registry''s (source dghs)'
  from gz_next.raw_dghs_loc l
having count(*) > 0;

-- ---------------------------------------------------------------------------------------------
-- the place spine: current unions / pourashavas, upazilas / city corporations, districts with outlines
create temp table gz_union as
select place_id, geom from pub.place where tier in ('union', 'pourashava') and status = 'current' and geom is not null;
create index on gz_union using gist (geom);
create temp table gz_upazila as
select place_id, district_id, geom from pub.place where tier in ('upazila', 'city_corporation') and status = 'current' and geom is not null;
create index on gz_upazila using gist (geom);
create temp table gz_district as
select place_id, geom from pub.place where tier = 'district' and status = 'current' and geom is not null;
create index on gz_district using gist (geom);
create temp table gz_bd as select st_union(geom) as geom from gz_district;

-- ---------------------------------------------------------------------------------------------
-- features
create table gz_next.feature (
  feature_id text primary key,
  source_id text not null references gz_next.source,
  kind text not null,
  kind_group text not null,
  site_ok bool not null,
  name_en text,
  name_bn text,
  names text[] not null default '{}',
  core_norm text,
  core_skel text,
  core_bn_skel text,
  geom geometry(Geometry, 4326),
  pt geometry(Point, 4326),
  village text,
  ward text,
  ext_ids jsonb,
  claimed_admin jsonb,
  district_id text,
  upazila_id text,
  union_id text,
  admin_conflict bool not null default false,
  source_date date,
  flags text[] not null default '{}',
  cluster_id bigint
);

-- OpenStreetMap: kind from the tags, refined by the name (an amenity=school named "… High School")
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, name_bn, names, geom, ward,
                             ext_ids, claimed_admin, source_date)
select 'osm:' || left(o.osm_type, 1) || o.osm_id, 'osm', k.kind, k.kind_group,
       k.kind_group not in ('settlement', 'water'),
       coalesce(nullif(o.name_en, ''), case when o.name !~ '[ঀ-৿]' then o.name end),
       coalesce(nullif(o.name_bn, ''), case when o.name ~ '[ঀ-৿]' then o.name end),
       array_remove(array[o.name, o.name_en, o.name_bn, o.alt_name, o.official_name, o.old_name, o.short_name], null),
       st_setsrid(st_geomfromgeojson(o.geom), 4326), o.addr_ward,
       jsonb_strip_nulls(jsonb_build_object('osm_type', o.osm_type, 'osm_id', o.osm_id, 'source', o.source_tag, 'source_name', o.source_name,
                                            'tag', o.kind)),
       jsonb_strip_nulls(jsonb_build_object('union', o.addr_union, 'city', o.addr_city, 'district', o.addr_district)),
       o.osm_timestamp::date
  from gz_next.raw_osm o
 cross join lateral (
   select case
     when o.kind_group = 'education' then
       case when o.kind ~ 'kindergarten|prep_school|childcare' then 'kindergarten'
            when o.kind ~ 'library' then 'library'
            when o.kind ~ 'university' then 'university'
            when n ~* 'school\s*(and|&)\s*college|স্কুল\s*(ও|এন্ড)\s*কলেজ' then 'school_college'
            when n ~* 'madras|madrsa|মাদ্রাসা|মাদরাসা' or o.kind ~ 'madras' then 'madrasa'
            when n ~* 'medical\s+college' then 'medical_college'
            when n ~* 'college|কলেজ' or o.kind ~ 'college' then 'college'
            when n ~* 'primary|\mg\.?p\.?s\M|\mpry\M|প্রাথমিক' or o.isced_level = '1' then 'school_primary'
            when n ~* 'high\s+school|secondary|উচ্চ|মাধ্যমিক|\mj\.?\s?h\.?\s?s\M' or o.isced_level ~ '^[23]' then 'school_secondary'
            else 'school' end
     when o.kind_group = 'religious' then
       case when o.kind ~ 'grave_yard' then 'graveyard'
            when n ~* 'eid\s*-?\s*gah|idgah|eidgha|ঈদগাহ' then 'eidgah'
            when o.religion = 'muslim' or o.kind ~ 'mosque' or n ~* 'mosque|masjid|mosjid|মসজিদ' then 'mosque'
            when o.religion = 'hindu' or o.kind ~ 'temple' or n ~* 'mandir|mondir|temple|মন্দির' then 'temple'
            when o.religion = 'christian' or o.kind ~ 'church|cathedral' or n ~* 'church|গির্জা' then 'church'
            when o.religion = 'buddhist' or n ~* 'pagoda|kyang|vihara|বিহার' then 'pagoda'
            else 'place_of_worship' end
     when o.kind_group = 'market' then case when n ~* 'growth\s+cent' then 'growth_centre' else 'market' end
     when o.kind_group = 'health' then
       case when o.kind ~ 'dentist|doctors|doctor|social_facility' then 'clinic_private'
            when n ~* 'health\s+complex|\muhc\M|uzhc|স্বাস্থ্য\s+কমপ্লেক্স' then 'uhc'
            when n ~* 'community\s+clinic|কমিউনিটি\s+ক্লিনিক' then 'community_clinic'
            when n ~* 'family\s+welfare|fwc|পরিবার\s+কল্যাণ' then 'fwc'
            when o.kind ~ 'hospital' then 'hospital'
            else 'clinic' end
     when o.kind_group = 'government' then
       case when n ~* 'union\s+parishad|\mu\.?\s?p\.?\s+(office|complex|bhaban)|ইউনিয়ন\s+পরিষদ' then 'up_office'
            when n ~* 'upazila\s+(parishad|complex)|উপজেলা\s+পরিষদ' then 'upazila_complex'
            when o.kind ~ 'townhall' then 'townhall'
            when o.kind ~ 'post_office' then 'post_office'
            when o.kind ~ 'community_centre' then 'community_centre'
            when o.kind ~ 'courthouse' then 'courthouse'
            when o.kind ~ 'prison' then 'prison'
            else 'govt_office' end
     when o.kind_group = 'emergency' then
       -- (amenity=shelter: by its name, gz_next.shelter_kind - a school-cum-shelter is the school)
       case when o.kind ~ 'shelter' then coalesce(gz_next.shelter_kind(n), 'other') when o.kind ~ 'police' then 'police_station' else 'fire_station' end
     when o.kind_group = 'transport' then
       case when o.kind ~ 'ferry_terminal' then 'ghat' when o.kind ~ 'bus_station' then 'bus_station' else 'train_station' end
     when o.kind = 'man_made=ghat' then 'ghat'
     when o.kind_group = 'crossing' then 'bridge'
     when o.kind_group = 'water' then 'waterway'
     when o.kind_group = 'settlement' then case when o.kind = 'place=village' then 'village' else 'settlement' end
     else 'other' end as kind,
   case when o.kind_group = 'emergency' and o.kind ~ 'shelter' then coalesce(gz_next.kind_group_of(gz_next.shelter_kind(n)), 'other')
        when o.kind_group in ('education') then 'education'
        when o.kind_group = 'religious' then 'religious'
        when o.kind_group = 'market' then 'market'
        when o.kind_group = 'health' then 'health'
        when o.kind_group = 'government' then 'council'
        when o.kind_group = 'transport' or o.kind = 'man_made=ghat' then 'crossing'
        when o.kind_group = 'crossing' then 'crossing'
        when o.kind_group = 'water' then 'water'
        when o.kind_group = 'settlement' then 'settlement'
        else 'other' end as kind_group
   from (select concat_ws(' ', o.name, o.name_en, o.name_bn, o.official_name) as n) nn
 ) k
 where o.geom is not null and o.kind not in ('amenity=dentist', 'amenity=doctors', 'healthcare=doctor');

-- LGED 2005 school survey. SCH_TYPE (worked out from the names it carries): A government primary,
-- B registered non-government primary, C junior high, D other primary (NGPS, pre-cadet), F
-- community primary, G ebtedayee (primary) madrasa, H dakhil / alim (secondary) madrasa, I
-- kindergarten, J satellite primary; others unknown. Names: SCH_NAME (Latin, often without its kind
-- word: "SAHEBER HAT" is Saheber Hat GPS) and SCH_B_ADDR (legacy Bangla, decoded by bijoy.py).
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, name_bn, names, geom, village,
                             ext_ids, claimed_admin, source_date, flags)
select 'lged_edu:' || e.row_no, 'lged_edu',
       case when e.sch_type in ('A', 'B', 'D', 'F', 'J') then 'school_primary'
            when e.sch_type = 'C' then 'school_secondary'
            when e.sch_type in ('G', 'H') then 'madrasa'
            when e.sch_type = 'I' then 'kindergarten'
            when e.sch_name ~* 'primary|\mgps\M' then 'school_primary'
            when e.sch_name ~* 'high\s+school' then 'school_secondary'
            when e.sch_name ~* 'madras' then 'madrasa'
            when e.sch_name ~* 'college' then 'college'
            else 'school' end,
       'education', true,
       nullif(btrim(initcap(e.sch_name)), ''),
       case when e.sch_b_addr_bn_ok = 't' then nullif(e.sch_b_addr_bn, '') end,
       array_remove(array[nullif(btrim(e.sch_name), ''), case when e.sch_b_addr_bn_ok = 't' then nullif(e.sch_b_addr_bn, '') end], null),
       st_setsrid(st_makepoint(e.lon, e.lat), 4326),
       nullif(btrim(initcap(e.vill_name)), ''),
       jsonb_strip_nulls(jsonb_build_object('row_no', e.row_no, 'gps_id', e.gps_id, 'sch_code', e.sch_code, 'sch_type', e.sch_type)),
       jsonb_strip_nulls(jsonb_build_object('upz_code', e.upz_code, 'upazila', e.upz_name, 'district', e.dist_name, 'post', e.post)),
       e.survey_date,
       case when e.sch_b_addr_bn_ok = 't' then '{legacy_converted}'::text[] else '{}' end
  from gz_next.raw_lged_edu e
 where e.lon is not null and e.lat is not null
   -- a survey point with neither name can only be counted, never matched or shown
   and (nullif(btrim(e.sch_name), '') is not null or e.sch_b_addr_bn_ok = 't');

-- NSDI: the kind from the layer's type and the name (gz_next.nsdi_kind, kind_rules.sql; types no works title names are
-- left out). The layer's own "generic name" mark ("Post Office", "PS", "Union Health & Family
-- Welfare Centre") is kept: such a point never matches. One row per layer and object id.
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, name_bn, names, geom,
                             ext_ids, source_date, flags)
select 'nsdi:' || lower(n.layer) || ':' || n.objectid, 'nsdi', k.kind, gz_next.kind_group_of(k.kind), true,
       case when n.f_name !~ '[ঀ-৿]' then nullif(btrim(regexp_replace(n.f_name, '\s+', ' ', 'g')), '') end,
       case when n.f_name ~ '[ঀ-৿]' then nullif(btrim(regexp_replace(n.f_name, '\s+', ' ', 'g')), '') end,
       array_remove(array[nullif(btrim(regexp_replace(n.f_name, '\s+', ' ', 'g')), '')], null),
       st_setsrid(st_makepoint(n.lon, n.lat), 4326),
       jsonb_strip_nulls(jsonb_build_object('layer', n.layer, 'objectid', n.objectid, 'f_type', n.f_type)),
       n.source_date,
       case when n.name_is_generic then '{generic_name}'::text[] else '{}' end
  from gz_next.raw_nsdi n
 cross join lateral (select gz_next.nsdi_kind(n.f_type, n.f_name) as kind) k
 where n.lon is not null and n.lat is not null and k.kind is not null;

-- BANBEIS and DGHS: names only (geom null); their admin is read from the names they print
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, names, ext_ids, claimed_admin, source_date)
select 'banbeis:' || b.eiin, 'banbeis',
       case when b.institute_type = 'SCHOOL & COLLEGE' then 'school_college'
            when b.institute_type = 'MADRASHA' then 'madrasa'
            when b.institute_type = 'COLLEGE' then 'college'
            when b.institute_type ~ 'UNIVERSITY' then 'university'
            when b.institute_type = 'SCHOOL' and b.education_level ~* 'primary' then 'school_primary'
            when b.institute_type = 'SCHOOL' then 'school_secondary'
            else 'school' end,
       'education', false, initcap(b.name), array[b.name],
       jsonb_build_object('eiin', b.eiin, 'level', b.education_level),
       jsonb_build_object('district', b.district, 'thana', b.thana), make_date(b.survey_year, 1, 1)
  from (select distinct on (eiin) * from gz_next.raw_banbeis where eiin is not null order by eiin, survey_year desc) b;

insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, name_bn, names, ext_ids, claimed_admin)
select 'dghs:' || d.facility_id, 'dghs',
       gz_next.dghs_kind(d.facility_type), 'health', false, d.name, nullif(d.name_bn, ''), array_remove(array[d.name, nullif(d.name_bn, '')], null),
       jsonb_build_object('dghs_code', d.code, 'type', d.facility_type),
       jsonb_strip_nulls(jsonb_build_object('district', d.district, 'upazila', d.upazila, 'union', d.union_name, 'paurasava', d.paurasava))
  from gz_next.raw_dghs d;

-- DGHS's points: one per public facility with a point (a private one has no registry row here, so
-- it stays out), its kind and names from the registry. A point typed with fewer than three decimals
-- (a grid of about 1 km) is never a site (gz_next.dghs_point_flag below).
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, name_bn, names, geom,
                             ext_ids, claimed_admin, source_date)
select 'dghs_loc:' || d.facility_id, 'dghs_loc', k.kind, 'health', k.kind <> 'health_other',
       d.name, nullif(d.name_bn, ''), array_remove(array[d.name, nullif(d.name_bn, '')], null),
       st_setsrid(st_makepoint(l.lon, l.lat), 4326),
       jsonb_strip_nulls(jsonb_build_object('facility_id', d.facility_id, 'dghs_code', d.code, 'type', d.facility_type,
         'decimals', gz_next.coord_decimals(l.coord_text), 'point_facilities', l.point_facilities)),
       jsonb_strip_nulls(jsonb_build_object('district', d.district, 'upazila', d.upazila, 'union', d.union_name, 'paurasava', d.paurasava)),
       case when l.updated_date ~ '^\d{4}-\d\d-\d\d$' then l.updated_date::date end
  from gz_next.raw_dghs_loc l
  join gz_next.raw_dghs d using (facility_id)
 cross join lateral (select gz_next.dghs_kind(d.facility_type) as kind) k
 where l.coord_status = 'given' and l.lat is not null and l.lon is not null;

-- DeshMap's own pins: a P1 point whose coordinates were typed in a record (the warehouse's
-- gps_confirmed and pin_union_from_text, DeshMap's gps_text; not gps_only of low confidence) that
-- passed every pin check, with the one institution its title names (etl.site_phrase). One feature
-- per work and phrase; the back-test leaves out the pins of the same work and identical titles.
create temp table gz_pin as
select wp.work_id, wp.seq, wp.record_id, wp.geom, wp.evidence, wp.district_id, wp.upazila_id, wp.union_id,
       w.anchor_record_id, w.title_en, w.signed_at, w.published_at
  from pub.work_place wp join pub.work w using (work_id)
 where wp.precision = 1 and geometrytype(wp.geom) = 'POINT' and wp.evidence in ('gps_confirmed', 'pin_union_from_text', 'gps_text')
   and w.title_en is not null
   and (select count(*) from pub.work_place o where o.work_id = wp.work_id and o.precision = 1) = 1;
set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
create temp table gz_pin_phrase as
select t.title_en, p.inst_name, p.inst_type, p.core_norm, p.all_items, count(*) over (partition by t.title_en) as n
  from (select distinct title_en from gz_pin) t, lateral etl.site_phrase(t.title_en) p;
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;
insert into gz_next.feature (feature_id, source_id, kind, kind_group, site_ok, name_en, names, geom, ext_ids,
                             district_id, upazila_id, union_id, source_date)
select 'deshmap_pin:' || p.anchor_record_id || '-' || p.seq, 'deshmap_pin', s.inst_type,
       case when s.inst_type ~ 'school|college|madrasa' then 'education'
            when s.inst_type in ('mosque', 'eidgah', 'graveyard', 'temple', 'church', 'pagoda') then 'religious'
            when s.inst_type in ('market', 'growth_centre') then 'market'
            when s.inst_type in ('uhc', 'community_clinic', 'fwc', 'hospital') then 'health'
            when s.inst_type = 'ghat' then 'crossing'
            else 'council' end,
       true, s.inst_name, array[s.inst_name], p.geom,
       jsonb_build_object('work_id', p.work_id, 'record_id', p.record_id, 'title_norm', md5(public.dm_norm(p.title_en)),
                          'evidence', p.evidence),
       p.district_id, p.upazila_id, p.union_id, coalesce(p.signed_at, p.published_at::date)
  from gz_pin p
  join gz_pin_phrase s on s.title_en = p.title_en and s.n = 1 and s.all_items;

-- ---------------------------------------------------------------------------------------------
-- the point of each feature: a point as is; a compound's point on its surface when it is no
-- larger than 5 ha (a bigger polygon is an area, not a site); a line's (bridge's) middle point
update gz_next.feature set pt = case
    when geometrytype(geom) = 'POINT' then geom
    when geometrytype(geom) in ('POLYGON', 'MULTIPOLYGON') and st_area(geom::geography) <= 50000 then st_pointonsurface(geom)
    when geometrytype(geom) in ('LINESTRING') then st_lineinterpolatepoint(geom, 0.5)
    when geometrytype(geom) in ('MULTILINESTRING') then st_pointonsurface(geom)
  end
 where geom is not null;
update gz_next.feature set flags = array_append(flags, 'large_area')
 where geom is not null and pt is null and geometrytype(geom) in ('POLYGON', 'MULTIPOLYGON');

-- outside Bangladesh (outside every district outline, by more than 1 km): flagged, never a site
-- (OpenStreetMap's extract runs a little over the border)
update gz_next.feature f set flags = array_append(flags, 'outside_bd'), site_ok = false
 where f.pt is not null and not exists (select 1 from gz_district d where st_dwithin(d.geom, f.pt, 0.01));

-- admin ids by point-in-outline (the features DeshMap's pins gave keep the pin's own)
update gz_next.feature f set union_id = u.place_id
  from gz_union u where f.pt is not null and f.source_id <> 'deshmap_pin' and st_intersects(u.geom, f.pt);
update gz_next.feature f set upazila_id = u.place_id, district_id = u.district_id
  from gz_upazila u where f.pt is not null and f.source_id <> 'deshmap_pin' and st_intersects(u.geom, f.pt);
update gz_next.feature f set district_id = d.place_id
  from gz_district d where f.pt is not null and f.district_id is null and st_intersects(d.geom, f.pt);

-- name lists: district by name, upazila (thana) by name inside it
create temp table gz_alias as
select a.alias_norm, a.place_id, p.tier, coalesce(p.district_id, p.place_id) as district_id
  from pub.place_alias a join pub.place p using (place_id)
 where p.status = 'current' and coalesce(a.source, '') <> 'acronym';
create index on gz_alias (alias_norm, tier);
update gz_next.feature f set district_id = d.place_id
  from (select distinct on (f2.feature_id) f2.feature_id, a.place_id
          from gz_next.feature f2 join gz_alias a on a.alias_norm = public.dm_norm(f2.claimed_admin ->> 'district') and a.tier = 'district'
         where f2.source_id in ('banbeis', 'dghs') order by f2.feature_id, a.place_id) d
 where d.feature_id = f.feature_id;
update gz_next.feature f set upazila_id = x.place_id
  from (select f2.feature_id, min(a.place_id) as place_id
          from gz_next.feature f2
          join gz_alias a on a.alias_norm = public.dm_norm(regexp_replace(coalesce(f2.claimed_admin ->> 'thana', f2.claimed_admin ->> 'upazila'), '\m(sadar|upazila|thana|model)\M', '', 'gi'))
                          or a.alias_norm = public.dm_norm(coalesce(f2.claimed_admin ->> 'thana', f2.claimed_admin ->> 'upazila'))
         where f2.source_id in ('banbeis', 'dghs') and a.tier in ('upazila', 'city_corporation') and a.district_id = f2.district_id
         group by f2.feature_id having count(distinct a.place_id) = 1) x
 where x.feature_id = f.feature_id;

-- the LGED survey's own upazila (2005) against the outline the point lies in
update gz_next.feature f set admin_conflict = true
 where f.source_id = 'lged_edu' and f.upazila_id is not null
   and coalesce(f.claimed_admin ->> 'upazila', '') <> ''
   -- (the survey spells names its own way: "BAKHERGONJ" is Bakerganj, "ROWZAN" Raozan; compared by
   -- consonant skeleton, the first five consonants, so "X SADAR" and "X-S" are X)
   and not exists (select 1 from gz_alias a
                    where a.place_id = f.upazila_id
                      and left(public.dm_skel(regexp_replace(a.alias_norm, '\m(sadar|sador)\M', '', 'g')), 5)
                        = left(public.dm_skel(regexp_replace(f.claimed_admin ->> 'upazila', '([- ]S|[- ]?SADAR)$', '', 'i')), 5));

-- a DGHS point in another upazila than its registry row names (as for the LGED survey: the point or
-- the row is wrong; 124 of the 337 DGHS points more than 5 km from their OpenStreetMap or NSDI
-- namesake, 1 of the 2,608 within 150 m, card K2d)
update gz_next.feature f set admin_conflict = true
  from gz_next.feature d
 where f.source_id = 'dghs_loc' and d.feature_id = 'dghs:' || (f.ext_ids ->> 'facility_id')
   and f.upazila_id is not null and d.upazila_id is not null and f.upazila_id <> d.upazila_id;

-- ---------------------------------------------------------------------------------------------
-- names normalised: the core is the name without its kind and generic words (etl.inst_core;
-- the LGED survey's Latin names carry no kind word, so nothing is cut from their end)
update gz_next.feature set
  core_norm = nullif(etl.inst_core(coalesce(name_en, name_bn), source_id <> 'lged_edu'), '');
update gz_next.feature set core_skel = nullif(public.dm_skel(core_norm), '') where core_norm ~ '[a-z]';
update gz_next.feature set core_bn_skel = nullif(public.dm_bn_skel(etl.inst_core(name_bn, true)), '') where name_bn is not null;
update gz_next.feature set core_bn_skel = nullif(public.dm_bn_skel(core_norm), '') where core_bn_skel is null and core_norm ~ '[ঀ-৿]';
update gz_next.feature set flags = array_append(flags, 'generic_name') where core_norm is null and kind_group <> 'settlement'
   and not 'generic_name' = any (flags);

-- a site kind on a place's centre (within 30 m of an admin centre or a village point) is suspect
update gz_next.feature f set flags = array_append(f.flags, 'on_place_centre')
 where f.site_ok and f.pt is not null and f.source_id <> 'deshmap_pin'
   and exists (select 1 from pub.place p where p.centre is not null and st_dwithin(p.centre, f.pt, 0.0004)
                 and st_dwithin(p.centre::geography, f.pt::geography, 30));

-- the same point given twice by one source under different names (the survey has copies; so has
-- the NSDI layer: "Tongtingdanga Market (Daily)" twice is one market, two names on one spot is neither)
-- (the point index first, and only nested loops on it: with NSDI's 137,000 points the planner
-- otherwise hashes on source_id or kind group and compares every pair, which does not finish; with
-- it, about a second; reset after the pairs below)
create index on gz_next.feature using gist (pt);
analyze gz_next.feature;
set enable_hashjoin = off;
set enable_mergejoin = off;
update gz_next.feature f set flags = array_append(f.flags, 'duplicate_point')
 where f.pt is not null and f.source_id in ('lged_edu', 'nsdi')
   and exists (select 1 from gz_next.feature o where o.source_id = f.source_id and o.feature_id <> f.feature_id
                 and o.pt is not null and st_dwithin(o.pt, f.pt, 0.00001) and o.core_norm is distinct from f.core_norm
                 -- (card K2b: NSDI often has a shelter row - "Cyclone Shelter", "Flood Shelter
                 -- Centre", "Antahori Cyclone Shelter" - on the very spot of the school that is the
                 -- shelter; it is no second name for that school and must not block it. Two shelter
                 -- rows under different names on one spot still mark each other.)
                 and not (coalesce(o.ext_ids->>'f_type', '') ~* '^\s*cyc?lone?\s+(shel+ter|cent)'
                          and coalesce(f.ext_ids->>'f_type', '') !~* '^\s*cyc?lone?\s+(shel+ter|cent)'));

-- DGHS's points (card K2d; gz_next.dghs_point_flag): a coordinate typed coarsely is no site; one given
-- to two facilities of different names is a default, not either (duplicate_point; 789 on 24 Dec
-- 2026, mostly union offices' points); one on the centroid of the union, upazila or district outline
-- it lies in is a place typed as a site (on_place_centre, as the pin rule docs/DATA.md
-- "point_on_place_centre"; the label points are pub.place.centre, above)
-- (each outline's centroid once, not once per point)
create temp table gz_centroid as
select place_id, st_centroid(geom)::geography as c from gz_union
union all select place_id, st_centroid(geom)::geography from gz_upazila
union all select place_id, st_centroid(geom)::geography from gz_district;
create index on gz_centroid (place_id);
create temp table gz_dghs_pt as
select f.feature_id,
       gz_next.dghs_point_flag((f.ext_ids ->> 'decimals')::int,
         (select count(*) from gz_next.feature o
           where o.source_id = 'dghs_loc' and o.feature_id <> f.feature_id
             and o.pt is not null and st_dwithin(o.pt, f.pt, 0.00001) and o.core_norm is distinct from f.core_norm)::int,
         (select min(st_distance(g.c, f.pt::geography)) from gz_centroid g
           where g.place_id in (f.union_id, f.upazila_id, f.district_id))) as flag
  from gz_next.feature f where f.source_id = 'dghs_loc' and f.pt is not null;
update gz_next.feature f set site_ok = false
  from gz_dghs_pt x where x.feature_id = f.feature_id and x.flag = 'coarse_point';
update gz_next.feature f set flags = array_append(f.flags, x.flag)
  from gz_dghs_pt x where x.feature_id = f.feature_id and x.flag in ('duplicate_point', 'on_place_centre')
   and not x.flag = any (f.flags);

create index on gz_next.feature (upazila_id, kind_group);
create index on gz_next.feature (union_id);
create index on gz_next.feature using gin (core_norm gin_trgm_ops);

-- ---------------------------------------------------------------------------------------------
-- cluster: one institution across sources - same kind group, equal core (norm or skeleton, or
-- Bangla skeleton against Latin), points within 150 m. Built as connected pairs (union-find by
-- repeated min-propagation).
create temp table gz_pair as
select a.feature_id as a, b.feature_id as b
  from gz_next.feature a
  join gz_next.feature b on b.feature_id > a.feature_id and b.kind_group = a.kind_group
   and b.pt is not null and st_dwithin(a.pt, b.pt, 0.0016) and st_dwithin(a.pt::geography, b.pt::geography, 150)
 where a.pt is not null and a.site_ok and b.site_ok
   and (a.core_norm = b.core_norm or a.core_skel = b.core_skel
        or a.core_bn_skel = b.core_skel or a.core_skel = b.core_bn_skel or a.core_bn_skel = b.core_bn_skel);
reset enable_hashjoin;
reset enable_mergejoin;
create temp table gz_cl as select feature_id, etl.stable_id(feature_id) as cid from gz_next.feature where pt is not null and site_ok;
create index on gz_cl (feature_id);
do $$
declare n int;
begin
  loop
    with m as (
      select x.f, min(x.cid) as cid from (
        select p.a as f, c.cid from gz_pair p join gz_cl c on c.feature_id = p.b
        union all select p.b, c.cid from gz_pair p join gz_cl c on c.feature_id = p.a) x group by x.f)
    update gz_cl c set cid = m.cid from m where m.f = c.feature_id and m.cid < c.cid;
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
end $$;
update gz_next.feature f set cluster_id = c.cid from gz_cl c where c.feature_id = f.feature_id;

update gz_next.source s set n_rows = (select count(*) from gz_next.feature f where f.source_id = s.source_id);
analyze gz_next.feature;

\echo gz: features by source and kind group
select source_id, kind_group, count(*) as features, count(pt) as with_point, count(core_norm) as named,
       count(*) filter (where site_ok) as site_ok, count(*) filter (where 'legacy_converted' = any (flags)) as legacy_bn,
       count(*) filter (where admin_conflict) as admin_conflict
  from gz_next.feature group by 1, 2 order by 1, 2;
\echo gz: clusters with two or more sources
select count(*) as clusters, count(*) filter (where n_src >= 2) as multi_source
  from (select cluster_id, count(distinct source_id) as n_src from gz_next.feature where cluster_id is not null group by 1) c;
