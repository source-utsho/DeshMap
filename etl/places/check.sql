-- Assertions on the place spine. psql variables: schema (default pub via run.sh), suffix (''
-- for the live tables, '__build' for freshly built ones before the swap).
-- Every failed assertion is collected, then the script raises one exception listing them all,
-- so with ON_ERROR_STOP the exit status is non-zero and nothing gets swapped in.
--
--   docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -v schema=pub -v suffix= -U deshmap -d deshmap -f - < etl/places/check.sql

\set ON_ERROR_STOP on
set client_min_messages = warning;

\set place :"schema".place:suffix
\set place_alias :"schema".place_alias:suffix
\set road :"schema".road:suffix
\set road_unit :"schema".road_unit:suffix

create temp view v_place as select * from :place;
create temp view v_alias as select * from :place_alias;
-- A road map from before card RD1 (a pub not rebuilt since, or after a rollback) has no code_basis and
-- no road_unit: its roads are all the file's, and the RD1 checks below are skipped.
select exists (select 1 from information_schema.columns
                where table_schema = :'schema' and table_name = 'road' || :'suffix' and column_name = 'code_basis') as rd1_roads,
       to_regclass(:'schema' || '.road_unit' || :'suffix') is not null as rd1_units,
       :'suffix' = '__build' as rd1_before_step_36 \gset
\if :rd1_roads
create temp view v_road as select * from :road;
\else
create temp view v_road as select r.*, 'file'::text as code_basis from :road r;
\endif
\if :rd1_units
create temp view v_road_unit as select * from :road_unit;
\endif

create temp table t_fail (name text, detail text);

-- 1. every area is there, once -----------------------------------------------------------------
insert into t_fail
select 'row count', format('%s places, %s areas in src.area', (select count(*) from v_place), (select count(*) from src.area))
where (select count(*) from v_place) <> (select count(*) from src.area);

insert into t_fail
select 'tier counts', format('%s: %s', tier, count(*))
from v_place group by tier
having (tier = 'national' and count(*) <> 1) or (tier = 'division' and count(*) <> 8) or (tier = 'district' and count(*) <> 64);

-- 2. outlines ------------------------------------------------------------------------------------
insert into t_fail
select 'division / district without outline', string_agg(place_id, ', ')
from v_place where tier in ('division', 'district', 'national') and not has_outline having count(*) > 0;

-- Floors, not exact counts: the source list grows. Today: 495 current upazilas, 12 city
-- corporations, 4,373 current unions and 294 current pourashavas have an outline.
insert into t_fail
select 'outline floor', format('%s with outline: %s, floor %s', f.what, n.n, f.floor)
from (values ('upazila', 495), ('city_corporation', 12), ('union', 4300), ('pourashava', 285)) f(what, floor)
join (select tier, count(*) filter (where has_outline and status = 'current') as n from v_place group by tier) n on n.tier = f.what
where n.n < f.floor;

insert into t_fail
select 'has_outline disagrees with geom', string_agg(place_id, ', ')
from v_place where has_outline <> (geom is not null) having count(*) > 0;

insert into t_fail
select 'outline columns incomplete', string_agg(place_id, ', ')
from v_place
where has_outline and (geom_z9 is null or geom_z6 is null or centre is null or bbox is null or area_sqkm is null or outline_source is null)
having count(*) > 0;

insert into t_fail
select 'bad geometry', format('%s: %s', col, string_agg(place_id, ', '))
from (
  select place_id, 'geom' as col, geom as g from v_place where geom is not null
  union all select place_id, 'geom_z9', geom_z9 from v_place where geom_z9 is not null
  union all select place_id, 'geom_z6', geom_z6 from v_place where geom_z6 is not null
) q
where not ST_IsValid(g) or ST_IsEmpty(g) or ST_SRID(g) <> 4326 or GeometryType(g) <> 'MULTIPOLYGON'
   or ST_XMin(g) < 88.0 or ST_XMax(g) > 92.7 or ST_YMin(g) < 20.5 or ST_YMax(g) > 26.7
group by col;

insert into t_fail
select 'centre outside own outline', string_agg(place_id, ', ')
from v_place where has_outline and not ST_Intersects(geom, centre) having count(*) > 0;

-- 3. every child lies inside its parent (interior point), where both have outlines ---------------
insert into t_fail
select 'child centre outside parent', format('%s: %s', c.tier, string_agg(c.place_id, ', '))
from v_place c join v_place p on p.place_id = c.parent_id
where c.has_outline and p.has_outline and not ST_Intersects(p.geom, c.centre)
group by c.tier;

insert into t_fail
select 'child centre outside parent at z9', format('%s: %s', c.tier, string_agg(c.place_id, ', '))
from v_place c join v_place p on p.place_id = c.parent_id
where c.has_outline and p.has_outline and not ST_Intersects(p.geom_z9, ST_PointOnSurface(c.geom_z9))
group by c.tier;

-- 4. the three administrative levels nest exactly, at every stored resolution --------------------
-- (an upazila sticks out of its district by no more than rounding noise; same for district in
-- division). Allowed: 1e-9 square degrees, about 10 square metres.
insert into t_fail
select 'not nested', format('%s %s sticks out of %s at %s', c.tier, c.place_id, p.place_id, r.col)
from v_place c
join v_place p on p.place_id = c.parent_id
cross join lateral (values ('geom', c.geom, p.geom), ('geom_z9', c.geom_z9, p.geom_z9), ('geom_z6', c.geom_z6, p.geom_z6)) r(col, cg, pg)
where c.tier in ('district', 'upazila', 'city_corporation') and c.has_outline
  and not ST_CoveredBy(r.cg, r.pg) and ST_Area(ST_Difference(r.cg, r.pg)) > 1e-9;

-- 5. a point falls in exactly one upazila: no two upazila / city-corporation outlines overlap,
-- and together they cover the country -----------------------------------------------------------
insert into t_fail
select 'upazila outlines overlap', format('%s: %s pairs', r.col, count(*))
from v_place a
join v_place b on a.place_id < b.place_id and a.geom && b.geom
cross join lateral (values ('geom', a.geom, b.geom), ('geom_z9', a.geom_z9, b.geom_z9), ('geom_z6', a.geom_z6, b.geom_z6)) r(col, ag, bg)
where a.tier in ('upazila', 'city_corporation') and b.tier in ('upazila', 'city_corporation')
  and a.has_outline and b.has_outline and ST_Overlaps(r.ag, r.bg)
group by r.col;

insert into t_fail
select 'union outlines overlap', format('%s pairs', count(*))
from v_place a join v_place b on a.place_id < b.place_id and a.geom && b.geom
where a.tier in ('union', 'pourashava') and b.tier in ('union', 'pourashava') and ST_Overlaps(a.geom, b.geom)
having count(*) > 0;

-- One upazila (Naldanga-type gaps) may be unkeyed in future editions; allow 0.5% of the country.
insert into t_fail
select 'upazilas do not cover the country',
       format('upazila area %s sq km of %s', round(u.km), round(n.km))
from (select sum(area_sqkm) as km from v_place where tier in ('upazila', 'city_corporation') and has_outline) u,
     (select area_sqkm as km from v_place where tier = 'national') n
where u.km < 0.995 * n.km or u.km > 1.0001 * n.km;

-- 6. tree, slugs, names ------------------------------------------------------------------------
insert into t_fail
select 'broken tree', string_agg(c.place_id, ', ')
from v_place c
where (c.tier <> 'national' and not exists (select 1 from v_place p where p.place_id = c.parent_id))
   or (c.tier not in ('national', 'division') and not exists (select 1 from v_place d where d.place_id = c.district_id and d.tier = 'district'))
   or (c.tier <> 'national' and not exists (select 1 from v_place d where d.place_id = c.division_id and d.tier = 'division'))
having count(*) > 0;

insert into t_fail
select 'duplicate slug', string_agg(slug, ', ')
from (select slug from v_place group by slug having count(*) > 1) q having count(*) > 0;

insert into t_fail
select 'bad slug', string_agg(place_id, ', ')
from v_place where slug is null or slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' having count(*) > 0;

insert into t_fail
select 'empty name', string_agg(place_id, ', ')
from v_place where btrim(name_bn) = '' or btrim(name_en) = '' or name_en ~* '^paurashava' having count(*) > 0;

-- 7. population adds up ------------------------------------------------------------------------
insert into t_fail
select 'population', format('%s sum %s, national %s', tier, sum(population), (select population from v_place where tier = 'national'))
from v_place where tier in ('division', 'district') group by tier
having sum(population) <> (select population from v_place where tier = 'national') or count(population) <> count(*);

-- 8. known coordinates ---------------------------------------------------------------------------
-- Well-known spots and the upazila / city corporation each must fall in (and, for some, the union
-- or pourashava). The point must fall in exactly that one.
create temp table t_spot (spot text, lat float8, lon float8, expect_upazila text, expect_union text);
insert into t_spot values
  ('Kapasia town, Gazipur',        24.1000, 90.5700, 'U-166', 'UN-3483'),
  ('Zero Point, Dhaka',            23.7275, 90.4107, 'CC-dhaka_south', null),
  ('Cox''s Bazar town',            21.4395, 91.9770, 'U-95', 'PS-BD20222499'),
  ('Sylhet city, Zindabazar',      24.8949, 91.8687, 'CC-sylhet', null),
  ('Rangpur city',                 25.7439, 89.2752, 'CC-rangpur', null),
  ('Khulna city',                  22.8456, 89.5403, 'CC-khulna', null),
  ('Barishal city',                22.7010, 90.3535, 'CC-barishal', null),
  ('Teknaf town',                  20.8640, 92.2980, 'U-100', 'PS-BD20229099'),
  ('Tetulia, Panchagarh',          26.4830, 88.3440, 'U-437', 'UN-955'),
  ('Shyamnagar, Satkhira',         22.3300, 89.1040, 'U-327', 'UN-2324'),
  ('Rajshahi city, Shaheb Bazar',  24.3667, 88.6000, 'CC-rajshahi', null),
  ('Chattogram, New Market',       22.3350, 91.8325, 'CC-chittagong', null),
  ('Mymensingh town',              24.7539, 90.4073, 'CC-mymensingh', null),
  ('Cumilla, Kandirpar',           23.4607, 91.1809, 'CC-cumilla', null),
  ('Gazipur Chowrasta',            23.9999, 90.4203, 'CC-gazipur', null),
  ('Narayanganj, Chashara',        23.6238, 90.5000, 'CC-narayanganj', null),
  ('Bogura, Satmatha',             24.8466, 89.3773, 'U-330', null),
  ('Jashore town',                 23.1664, 89.2081, 'U-288', null),
  ('Dinajpur town',                25.6279, 88.6332, 'U-405', null),
  ('Kuakata beach',                21.8215, 90.1215, 'U-29', 'UN-1677'),
  ('Saint Martin''s Island',       20.6270, 92.3220, 'U-100', 'UN-3003'),
  ('Sreemangal town',              24.3065, 91.7296, 'U-465', null),
  ('Rangamati town',               22.6533, 92.1789, 'U-136', null),
  ('Paharpur Vihara, Naogaon',     25.0311, 88.9769, 'U-353', 'UN-218'),
  ('National Memorial, Savar',     23.9113, 90.2548, 'U-153', 'UN-3366'),
  ('Bhola town',                   22.6859, 90.6482, 'U-17', null),
  ('Uttara Sector 7, Dhaka',       23.8700, 90.3990, 'CC-dhaka_north', null),
  ('Sandwip',                      22.4900, 91.4400, 'U-75', null),
  ('Hatiya',                       22.2850, 91.1000, 'U-124', null),
  ('Mongla port',                  22.4890, 89.6000, 'U-275', null);

insert into t_fail
select 'known coordinate', format('%s (%s, %s): expected %s, found %s', s.spot, s.lat, s.lon, s.expect_upazila, coalesce(f.found, 'nothing'))
from t_spot s
left join lateral (
  select string_agg(p.place_id, ' + ' order by p.place_id) as found
  from v_place p
  where p.tier in ('upazila', 'city_corporation') and ST_Intersects(p.geom, ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326))
) f on true
where f.found is distinct from s.expect_upazila;

insert into t_fail
select 'known coordinate (union)', format('%s: expected %s, found %s', s.spot, s.expect_union, coalesce(f.found, 'nothing'))
from t_spot s
left join lateral (
  select string_agg(p.place_id, ' + ' order by p.place_id) as found
  from v_place p
  where p.tier in ('union', 'pourashava') and ST_Intersects(p.geom, ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326))
) f on true
where s.expect_union is not null and f.found is distinct from s.expect_union;

-- the same spots through the district and division tree
insert into t_fail
select 'known coordinate (district)', format('%s: upazila says %s, district outline says %s', s.spot, u.district_id, coalesce(d.place_id, 'nothing'))
from t_spot s
join v_place u on u.place_id = s.expect_upazila
left join v_place d on d.tier = 'district' and ST_Intersects(d.geom, ST_SetSRID(ST_MakePoint(s.lon, s.lat), 4326))
where d.place_id is distinct from u.district_id;

-- 9. aliases -----------------------------------------------------------------------------------
insert into t_fail
select 'alias not normalised', count(*)::text from v_alias where alias_norm <> public.dm_norm(alias) or alias_norm = '' having count(*) > 0;

insert into t_fail
select 'place without alias', string_agg(p.place_id, ', ')
from v_place p where not exists (select 1 from v_alias a where a.place_id = p.place_id) having count(*) > 0;

insert into t_fail
select 'alias for unknown place', count(*)::text
from v_alias a where not exists (select 1 from v_place p where p.place_id = a.place_id) having count(*) > 0;

-- Old and new spellings, Bangla and English, must all find the district.
create temp table t_lookup (typed text, tier text, expect_pcode text);
insert into t_lookup values
  ('Chittagong', 'district', 'BD2015'), ('Chattogram', 'district', 'BD2015'), ('চট্টগ্রাম', 'district', 'BD2015'),
  ('Comilla', 'district', 'BD2019'), ('Cumilla', 'district', 'BD2019'), ('কুমিল্লা', 'district', 'BD2019'),
  ('Jessore', 'district', 'BD4041'), ('Jashore', 'district', 'BD4041'), ('যশোর', 'district', 'BD4041'),
  ('Barisal', 'district', 'BD1006'), ('Barishal', 'district', 'BD1006'), ('বরিশাল', 'district', 'BD1006'),
  ('Bogra', 'district', 'BD5010'), ('Bogura', 'district', 'BD5010'), ('বগুড়া', 'district', 'BD5010'),
  ('Cox''s Bazar', 'district', 'BD2022'), ('Coxs Bazar', 'district', 'BD2022'), ('Coxsbazar', 'district', 'BD2022'), ('কক্সবাজার', 'district', 'BD2022'),
  ('B.Baria', 'district', 'BD2012'), ('Brahmanbaria', 'district', 'BD2012'),
  ('Maulvibazar', 'district', 'BD6058'), ('Moulvibazar', 'district', 'BD6058'),
  ('Chapai Nawabganj', 'district', 'BD5070'), ('Chapainawabganj', 'district', 'BD5070'),
  ('Jhalakathi', 'district', 'BD1042'), ('Netrakona', 'district', 'BD4572'),
  ('Chittagong', 'division', 'BD20'), ('Barisal', 'division', 'BD10'), ('ঢাকা', 'division', 'BD30'),
  ('Kapasia', 'upazila', 'BD303336'), ('কাপাসিয়া', 'upazila', 'BD303336'),
  ('Jessore Sadar', 'upazila', 'BD404147'), ('Bogra Sadar', 'upazila', 'BD501020');

insert into t_fail
select 'alias lookup', format('"%s" does not find the %s %s', l.typed, l.tier, l.expect_pcode)
from t_lookup l
where not exists (
  select 1 from v_alias a join v_place p using (place_id)
  where a.alias_norm = public.dm_norm(l.typed) and p.tier = l.tier and p.pcode = l.expect_pcode);

-- 10. roads ------------------------------------------------------------------------------------
insert into t_fail
select 'road count', format('%s roads for %s road codes in the LGED segments', (select count(*) from v_road where code_basis = 'file'),
                            (select count(distinct road_code) from src.lged_road_segments where road_code ~ '^[0-9]{9}$'))
where (select count(*) from v_road where code_basis = 'file') < 0.99 * (select count(distinct road_code) from src.lged_road_segments where road_code ~ '^[0-9]{9}$');

\if :rd1_roads
-- the uncoded units' roads (card RD1): one per (district, upazila, lgedcode) of the segments without
-- a code, under a key that is no LGED ID; nothing is derived before step 36 (the __build tables of
-- the places step), and on a built pub a derived code is nine digits on a road of basis 'derived'
insert into t_fail
select 'uncoded road count', format('%s roads for %s uncoded road groups in the LGED segments', (select count(*) from v_road where code_basis <> 'file'),
                                    (select count(distinct (district, upazila, lgedcode)) from src.lged_road_segments where road_code is null))
where (select count(*) from v_road where code_basis <> 'file')
      < 0.99 * (select count(distinct (district, upazila, lgedcode)) from src.lged_road_segments where road_code is null);

insert into t_fail
select 'uncoded road keys', count(*)::text
from v_road
where (code_basis = 'file') <> (road_code ~ '^[0-9]{9}$')
   or (code_basis <> 'file' and (road_code !~ '^lged2014:[0-9a-f]{8}:[0-9]{4}$' or unit_district is null or unit_upazila is null))
   or (:'rd1_before_step_36'::bool and (code_basis = 'derived' or code_derived is not null or code_refused is not null))
   or (code_basis <> 'file' and unit_share is null)
   or ((code_basis = 'derived') <> (code_derived is not null))
   or code_derived !~ '^[0-9]{9}$'
having count(*) > 0;
\endif

-- The census prefix must still say what the file says on the coded units (349 of 380 on 25 Dec
-- 2026): if outlines or P-codes change so that it does not, no uncoded unit may lean on it.
\if :rd1_units
insert into t_fail
select 'road unit census prefix', format('%s of %s coded units', count(*) filter (where bbs_prefix = file_prefix), count(*))
from v_road_unit where coded
having count(*) filter (where bbs_prefix = file_prefix) < 0.85 * count(*);
\endif

-- every road a work_location record is placed on (road_in_map) is among them
insert into t_fail
select 'road placed on but not built', count(*)::text
from src.work_location_road w where not exists (select 1 from v_road r where r.road_code = w.road_code)
having count(*) > 0.01 * (select count(*) from src.work_location_road);

insert into t_fail
select 'bad road geometry', count(*)::text
from v_road
where not ST_IsValid(geom) or ST_IsEmpty(geom) or ST_SRID(geom) <> 4326 or GeometryType(geom) <> 'MULTILINESTRING' or length_m <= 0
   or ST_XMin(geom) < 88.0 or ST_XMax(geom) > 92.7 or ST_YMin(geom) < 20.5 or ST_YMax(geom) > 26.7
having count(*) > 0;

insert into t_fail
select 'road upazila / district', count(*)::text
from v_road r
where (r.upazila_id is not null and not exists (select 1 from v_place p where p.place_id = r.upazila_id and p.tier in ('upazila', 'city_corporation')))
   or (r.district_id is not null and not exists (select 1 from v_place p where p.place_id = r.district_id and p.tier = 'district'))
   or (r.upazila_id is null) <> (r.district_id is null)
having count(*) > 0;

-- Nearly every road must land in an upazila (a handful run along the coast outside every outline).
insert into t_fail
select 'roads without upazila', format('%s of %s', count(*) filter (where upazila_id is null), count(*))
from v_road having count(*) filter (where upazila_id is null) > 0.005 * count(*);

-- ---------------------------------------------------------------------------------------------
\echo 'places: measured'
select tier,
       count(*) as places,
       count(*) filter (where has_outline) as with_outline,
       count(*) filter (where not has_outline) as without_outline,
       count(*) filter (where status = 'current') as current,
       count(*) filter (where status = 'current' and has_outline) as current_with_outline
from v_place group by tier
order by array_position(array['national', 'division', 'district', 'upazila', 'city_corporation', 'pourashava', 'union'], tier);

select (select count(*) from v_alias) as aliases, (select count(*) from v_road) as roads, (select count(*) from t_spot) as known_spots_checked;
\if :rd1_units
select coded, count(*) as units, count(*) filter (where share >= 0.8) as share_08, count(*) filter (where bbs_prefix = file_prefix) as census_prefix_is_file,
       (select count(*) from v_road r where (r.code_basis <> 'file') = not u.coded) as roads
  from v_road_unit u group by coded order by coded;
\endif

do $$
declare n int; msg text;
begin
  select count(*), string_agg(name || ': ' || left(detail, 400), E'\n') into n, msg from t_fail;
  if n > 0 then
    raise exception E'places check FAILED (% problem(s)):\n%', n, msg;
  end if;
end $$;

\echo 'places check passed'
