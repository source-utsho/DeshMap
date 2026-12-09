-- Builds <schema>.place__build from schema src. run.sh swaps it in as <schema>.place.
-- psql variable: schema (target schema). Needs public.dm_norm / dm_skel / dm_bn_skel.
--
-- Outline sources
--   division, district           COD-AB v03 ADM1 / ADM2, joined by P-code
--   upazila, city corporation    COD-AB v03 ADM3 at full resolution. Which ADM3 shape is which area
--                                comes from the engine's shapes file (keyed by area_id): its shapes
--                                are simplified copies of the same ADM3 polygons, so each one is
--                                paired with the ADM3 polygon it sits on. Using the unsimplified
--                                polygons keeps the three levels an exact, gap-free nesting.
--   union, pourashava            geoBoundaries ADM4 (name only), matched in section 3.

\set ON_ERROR_STOP on
set client_min_messages = warning;
set work_mem = '256MB';

create schema if not exists :"schema";

-- ---------------------------------------------------------------------------------------------
-- helpers (session-local)
-- ---------------------------------------------------------------------------------------------

-- A union / pourashava name reduced to the part that identifies it: brackets and the words that
-- only say what kind of place it is are dropped, the rest goes through dm_norm.
create function pg_temp.ukey(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(
           ' ' || public.dm_norm(regexp_replace(t, '\([^)]*\)?', ' ', 'g')) || ' ',
           ' (union|up|paurasaba|paurasab|pourasaba|pourosaba|municipaliti|part|ইউনিয়ন|পরিষদ|পৌরসভা)(?= )', ' ', 'g'),
           ' +', ' ', 'g'))
$$;

-- Same, but the words inside brackets are kept: "Jhalam (Uttar)" -> "jhalam utar".
create function pg_temp.ukey_full(t text) returns text language sql immutable as $$
  select pg_temp.ukey(translate(t, '()', '  '))
$$;

-- Only what is inside the brackets: "Satbak (Paschim Dighirpar)" -> "pascim dighirpar".
create function pg_temp.ukey_inner(t text) returns text language sql immutable as $$
  select pg_temp.ukey(coalesce(substring(t from '\(([^)]*)\)?'), ''))
$$;

-- Words in alphabetical order, so "Uttar Daudkandi" = "Daudkandi Uttar".
create function pg_temp.toks(t text) returns text language sql immutable as $$
  select coalesce(string_agg(w, ' ' order by w), '') from unnest(string_to_array(t, ' ')) w where w <> ''
$$;

-- Skeletons word by word, alphabetical, so word order does not matter for the loose comparisons.
create function pg_temp.skel_sorted(t text) returns text language sql immutable as $$
  select coalesce(string_agg(public.dm_skel(w), '' order by public.dm_skel(w)), '')
  from unnest(string_to_array(t, ' ')) w where w <> ''
$$;
create function pg_temp.bn_skel_sorted(t text) returns text language sql immutable as $$
  select coalesce(string_agg(public.dm_bn_skel(w), '' order by public.dm_bn_skel(w)), '')
  from unnest(string_to_array(t, ' ')) w where w <> ''
$$;

create function pg_temp.slugify(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(
           regexp_replace(normalize(lower(replace(replace(t, '''', ''), '’', '')), NFKD), '[\u0300-\u036F]', '', 'g'),
           '[^a-z0-9]+', '-', 'g'), '-')
$$;

-- "bogura" + "bogura-sadar" is "bogura-sadar", not "bogura-bogura-sadar".
create function pg_temp.slug_join(head text, tail text) returns text language sql immutable as $$
  select case when tail = head or tail like head || '-%' then tail else head || '-' || tail end
$$;

-- A name without the words that only say "the main / head-quarters one".
create function pg_temp.base_en(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(t, '\([^)]*\)?', ' ', 'g'), '\m(Sadar|Upazila|Adarsha|Model)\M', ' ', 'gi'))
$$;
create function pg_temp.base_bn(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(t, '\([^)]*\)?', ' ', 'g'), '(সদর|উপজেলা|আদর্শ|মডেল)', ' ', 'g'), ' +', ' ', 'g'))
$$;

-- Simplifies a set of polygons that share boundaries without opening gaps between them: the
-- boundaries are cut into arcs (one per shared stretch), each arc is simplified once, the faces
-- are rebuilt and each face is handed back to the polygon it lies in. GEOS in this container is
-- 3.9, so ST_CoverageSimplify (needs 3.12) is not available.
--   units: a table (id text, geom geometry); arcs: a table (arc geometry) made from it.
create function pg_temp.coverage_simplify(units regclass, arcs regclass, tol float8)
returns table (id text, geom geometry) language plpgsql as $$
begin
  return query execute format($q$
    with s as (select ST_SimplifyPreserveTopology(arc, %L) as arc from %s),
         f as (select (ST_Dump(ST_Polygonize(g))).geom as face from (select ST_Union(arc) as g from s) n)
    select u.id, ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Union(f.face)), 3))
    from f join %s u on ST_Intersects(u.geom, ST_PointOnSurface(f.face))
    group by u.id
  $q$, tol, arcs, units);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 1. upazila / city-corporation outlines: engine key -> COD-AB ADM3 polygon
-- ---------------------------------------------------------------------------------------------

create temp table t_adm3 as
select e.area_id as place_id, c.pcode as shape_pcode, 'engine key'::text as how
from src.engine_shape e
join src.cod_ab_shape c on c.adm_level = 3 and ST_Intersects(c.geom, ST_PointOnSurface(e.geom))
where ST_Area(ST_Intersection(e.geom, c.geom)) > 0.9 * ST_Area(ST_Union(e.geom, c.geom))
  and exists (select 1 from src.area a where a.area_id = e.area_id);

-- ADM3 polygons the engine file left unkeyed (one today: Naldanga, Natore): taken only when exactly
-- one current upazila without an outline in the same district has that name, in either script.
insert into t_adm3
select place_id, shape_pcode, 'name within district'
from (
  select a.area_id as place_id, c.pcode as shape_pcode,
         count(*) over (partition by c.pcode) as n_for_shape,
         count(*) over (partition by a.area_id) as n_for_area
  from src.cod_ab_shape c
  join src.area d on d.tier = 'district' and d.pcode = c.parent_pcode
  join src.area a on a.parent_id = d.area_id and a.tier = 'upazila' and a.status = 'current'
  where c.adm_level = 3
    and not exists (select 1 from t_adm3 t where t.shape_pcode = c.pcode)
    and not exists (select 1 from t_adm3 t where t.place_id = a.area_id)
    and public.dm_skel(c.name) <> ''
    and (public.dm_skel(a.name_en) = public.dm_skel(c.name) or public.dm_bn_skel(a.name_bn) = public.dm_skel(c.name))
) q
where n_for_shape = 1 and n_for_area = 1;

do $$
begin
  if (select count(*) from t_adm3) <> (select count(distinct place_id) from t_adm3)
     or (select count(*) from t_adm3) <> (select count(distinct shape_pcode) from t_adm3) then
    raise exception 'places: engine shapes and COD-AB ADM3 polygons do not pair one to one';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2. the outline of every division, district, upazila and city corporation
-- ---------------------------------------------------------------------------------------------

create temp table t_outline (
  place_id text primary key,
  geom geometry(MultiPolygon, 4326) not null,
  outline_source text not null,
  pcode_v03 text,
  name_v03 text
);

insert into t_outline
select t.place_id, c.geom, 'cod_ab_v03', c.pcode, c.name
from t_adm3 t join src.cod_ab_shape c on c.pcode = t.shape_pcode;

insert into t_outline
select a.area_id, c.geom, 'cod_ab_v03', c.pcode, c.name
from src.area a join src.cod_ab_shape c on c.pcode = a.pcode and c.adm_level = 2
where a.tier = 'district';

insert into t_outline
select a.area_id, c.geom, 'cod_ab_v03', c.pcode, c.name
from src.area a join src.cod_ab_shape c on c.pcode = a.pcode and c.adm_level = 1
where a.tier = 'division';

insert into t_outline
select a.area_id, (select ST_Multi(ST_Union(geom)) from src.cod_ab_shape where adm_level = 1), 'cod_ab_v03', 'BD', 'Bangladesh'
from src.area a where a.tier = 'national';

create index on t_outline using gist (geom);
analyze t_outline;

-- ---------------------------------------------------------------------------------------------
-- 3. unions and pourashavas: geoBoundaries ADM4 shape -> area
-- ---------------------------------------------------------------------------------------------
-- A shape may only go to a union (or pourashava) of the upazila whose outline contains the shape's
-- interior point, and only when the names agree. Rounds run from strict to loose; in every round a
-- pair is accepted only if, among everything still unmatched, the shape has exactly that one
-- candidate and the area has exactly that one candidate. Whatever is left stays without an outline.

create temp table t_shape as
select s.shape_id, s.shape_name, s.geom, ST_PointOnSurface(s.geom) as pt,
       s.shape_name ~* 'paurashav' as is_paura,
       null::text as upazila_id, null::text as district_id
from src.hdx_boundary_shape s;

update t_shape s
   set upazila_id = o.place_id, district_id = a.parent_id
  from t_outline o join src.area a on a.area_id = o.place_id
 where a.tier in ('upazila', 'city_corporation') and ST_Intersects(o.geom, s.pt);

create temp table t_child as
select a.area_id, a.tier, a.parent_id, p.parent_id as district_id, a.name_en, a.name_bn, a.pcode,
       a.tier = 'pourashava' as is_paura,
       exists (select 1 from t_outline o where o.place_id = a.parent_id) as parent_has_outline
from src.area a join src.area p on p.area_id = a.parent_id
where a.tier in ('union', 'pourashava');

-- Every Latin spelling known for a child. kind: main (brackets dropped), full (bracket words kept),
-- inner (bracket words only), host (first label of the council's website name, e.g. senhatiup -> senhati).
-- nosp / toks / skel are the three looser forms of the key, worked out once here.
create temp table t_child_key as
select area_id, kind, key, replace(key, ' ', '') as nosp, pg_temp.toks(key) as toks, pg_temp.skel_sorted(key) as skel
from (
  select distinct area_id, kind, key from (
    select area_id, 'main' as kind, pg_temp.ukey(name_en) as key from t_child
    union all select area_id, 'full', pg_temp.ukey_full(name_en) from t_child
    union all select area_id, 'inner', pg_temp.ukey_inner(name_en) from t_child
    union all
    select al.area_id, 'main', pg_temp.ukey(al.alias_norm)
    from src.area_alias al join t_child c using (area_id)
    where al.source <> 'hostname' and al.alias_norm !~ '[\u0980-\u09FF]'
    union all
    select al.area_id, 'host',
           pg_temp.ukey(regexp_replace(split_part(regexp_replace(al.alias_norm, '^www\.', ''), '.', 1), '(up|union)$', ''))
    from src.area_alias al join t_child c using (area_id)
    where al.source = 'hostname'
  ) q
  where key ~ '[a-z]'
) d;

create temp table t_shape_key as
select shape_id, kind, key, replace(key, ' ', '') as nosp, pg_temp.toks(key) as toks, pg_temp.skel_sorted(key) as skel
from (
  select distinct shape_id, kind, key from (
    select shape_id, 'main' as kind, pg_temp.ukey(shape_name) as key from t_shape
    union all select shape_id, 'full', pg_temp.ukey_full(shape_name) from t_shape
    union all select shape_id, 'inner', pg_temp.ukey_inner(shape_name) from t_shape
  ) q
  where key ~ '[a-z]'
) d;

alter table t_child add column bn_skel text, add column bn_skel_full text;
update t_child set bn_skel = pg_temp.bn_skel_sorted(pg_temp.ukey(name_bn)),
                   bn_skel_full = pg_temp.bn_skel_sorted(pg_temp.ukey_full(name_bn));

-- Candidate pairs with every comparison worked out once.
--   scope 'upazila'  : the child's parent upazila contains the shape.
--   scope 'district' : the child's parent upazila has no outline at all (upazilas created after the
--                      outlines were drawn), so the shape only has to lie in the same district.
create temp table t_pair as
select s.shape_id, c.area_id,
       case when c.parent_id = s.upazila_id then 'upazila' else 'district' end as scope,
       bool_or(sk.kind = 'main' and ck.kind = 'main' and sk.key = ck.key) as m_exact,
       bool_or(sk.kind in ('main', 'full') and ck.kind in ('main', 'full')
               and (sk.nosp = ck.nosp or sk.toks = ck.toks)) as m_loose,
       bool_or((sk.kind = 'inner') <> (ck.kind = 'inner') and ck.kind <> 'host' and sk.nosp = ck.nosp) as m_inner,
       bool_or(ck.kind = 'host' and sk.kind = 'main' and sk.nosp = ck.nosp) as m_host,
       bool_or(sk.kind in ('main', 'full') and ck.kind in ('main', 'full')
               and length(sk.skel) >= 3 and sk.skel = ck.skel) as m_skel,
       bool_or(sk.kind in ('main', 'full') and length(sk.skel) >= 3
               and sk.skel in (c.bn_skel, c.bn_skel_full)) as m_bn,
       max(similarity(sk.nosp, ck.nosp)) filter (where sk.kind = 'main' and ck.kind = 'main') as sim,
       min(levenshtein(sk.skel, ck.skel)) filter (where sk.kind = 'main' and ck.kind = 'main') as lev,
       min(levenshtein(sk.skel, c.bn_skel)) filter (where sk.kind = 'main') as bn_lev,
       min(length(sk.skel)) filter (where sk.kind = 'main') as skel_len
from t_shape s
join t_child c on c.is_paura = s.is_paura
              and (c.parent_id = s.upazila_id
                   or (not c.parent_has_outline and c.district_id = s.district_id))
join t_shape_key sk on sk.shape_id = s.shape_id
join t_child_key ck on ck.area_id = c.area_id
group by s.shape_id, c.area_id, c.parent_id, s.upazila_id;

-- Pourashava shapes that carry no name of their own ("Paurashava") against pourashava rows that
-- carry none either ("Paurashava Paurashava"): both mean "the pourashava of this upazila".
insert into t_pair (shape_id, area_id, scope, m_exact, m_loose, m_inner, m_host, m_skel, m_bn)
select s.shape_id, c.area_id, 'bare', false, false, false, false, false, false
from t_shape s join t_child c on c.parent_id = s.upazila_id and c.is_paura and s.is_paura
where pg_temp.ukey(s.shape_name) = '' and pg_temp.ukey(c.name_en) = '';

create temp table t_match (
  shape_id text primary key,
  area_id text not null unique,
  method text not null,
  confidence text not null
);

create function pg_temp.accept(p_method text, p_confidence text, p_cond text) returns int
language plpgsql as $$
declare n int;
begin
  execute format($q$
    with c as (
      select p.shape_id, p.area_id from t_pair p
      where (%s)
        and not exists (select 1 from t_match m where m.shape_id = p.shape_id)
        and not exists (select 1 from t_match m where m.area_id = p.area_id)
    )
    insert into t_match
    select shape_id, area_id, %L, %L
    from (select c.*, count(*) over (partition by shape_id) as n_s, count(*) over (partition by area_id) as n_a from c) q
    where n_s = 1 and n_a = 1
  $q$, p_cond, p_method, p_confidence);
  get diagnostics n = row_count;
  return n;
end $$;

select pg_temp.accept('exact name', 'high', $$scope = 'upazila' and m_exact$$) as exact_name \gset
select pg_temp.accept('same words, other order or spacing', 'high', $$scope = 'upazila' and m_loose$$) as loose_name \gset
select pg_temp.accept('only pourashava of the upazila', 'high', $$scope = 'bare'$$) as bare_pourashava \gset
select pg_temp.accept('romanisation agrees with English and Bangla name', 'high', $$scope = 'upazila' and m_skel and m_bn$$) as skel_both \gset
select pg_temp.accept('name in brackets', 'medium', $$scope = 'upazila' and m_inner$$) as bracket_name \gset
select pg_temp.accept('council website name', 'medium', $$scope = 'upazila' and m_host$$) as host_name \gset
select pg_temp.accept('romanisation agrees with English name', 'medium', $$scope = 'upazila' and m_skel$$) as skel_en \gset
select pg_temp.accept('romanisation agrees with Bangla name', 'medium', $$scope = 'upazila' and m_bn$$) as skel_bn \gset
-- One consonant apart, and either most of the letters agree or the Bangla spelling backs it up.
select pg_temp.accept('near spelling', 'medium',
  $$scope = 'upazila' and skel_len >= 4 and lev <= 1 and (sim >= 0.5 or bn_lev <= 1)$$) as near_spelling \gset
select pg_temp.accept('near spelling', 'medium',
  $$scope = 'upazila' and lev = 0 and sim >= 0.5$$) as near_spelling_short \gset
-- Children of upazilas that have no outline: exact name only, unique in the district.
select pg_temp.accept('exact name, parent upazila has no outline', 'medium', $$scope = 'district' and (m_exact or m_loose)$$) as district_exact \gset

\echo 'union matching rounds:' exact=:exact_name loose=:loose_name bare_pourashava=:bare_pourashava skel_both=:skel_both bracket=:bracket_name host=:host_name skel_en=:skel_en skel_bn=:skel_bn near=:near_spelling near_short=:near_spelling_short district=:district_exact

-- COD-PS 2020 P-code of a matched shape: the ADM4 unit with the shape's name under the P-code of
-- the upazila the match landed in, when there is exactly one.
create temp table t_match_pcode as
select m.area_id, min(u.pcode) as pcode
from t_match m
join t_shape s on s.shape_id = m.shape_id
join t_child c on c.area_id = m.area_id
join src.area p on p.area_id = c.parent_id
join src.hdx_admin_unit u on u.edition = 'cod_ps_2020' and u.adm_level = 4
                         and u.parent_pcode = p.pcode and u.name = s.shape_name
group by m.area_id
having count(*) = 1;

-- Kept in src for audit: what matched and how, and what did not.
drop table if exists src.places_union_match;
create table src.places_union_match as
select m.shape_id, s.shape_name, m.area_id as place_id, c.name_en, c.name_bn, c.parent_id as upazila_id,
       m.method, m.confidence, mp.pcode as pcode_cod_ps_2020,
       c.pcode is not null and mp.pcode is not null and c.pcode = mp.pcode as pcode_agrees,
       c.pcode is not null and mp.pcode is not null and c.pcode <> mp.pcode as pcode_conflicts
from t_match m
join t_shape s on s.shape_id = m.shape_id
join t_child c on c.area_id = m.area_id
left join t_match_pcode mp on mp.area_id = m.area_id;

drop table if exists src.places_shape_unmatched;
create table src.places_shape_unmatched as
select s.shape_id, s.shape_name, s.upazila_id as lies_in,
       case
         when s.upazila_id is null then 'outside every upazila outline'
         when s.shape_name ~* '^ward' then 'city ward (wards are not in the place list)'
         when a.tier = 'city_corporation' then 'inside a city corporation (its old unions are not in the place list)'
         when exists (select 1 from t_child c join t_child_key k using (area_id) join t_shape_key sk on sk.key = k.key and sk.shape_id = s.shape_id
                      where c.district_id = s.district_id and c.parent_id <> s.upazila_id and c.parent_has_outline
                        and not exists (select 1 from t_match m where m.area_id = c.area_id))
           then 'a union of that name exists in the district but under another upazila than the one the shape lies in'
         else 'no union of that name left in the upazila'
       end as reason
from t_shape s left join src.area a on a.area_id = s.upazila_id
where not exists (select 1 from t_match m where m.shape_id = s.shape_id);

insert into t_outline (place_id, geom, outline_source)
select m.area_id, s.geom, 'geoboundaries_adm4'
from t_match m join t_shape s on s.shape_id = m.shape_id;

-- ---------------------------------------------------------------------------------------------
-- 4. pre-simplified outlines for low zooms
-- ---------------------------------------------------------------------------------------------
-- z9: about 55 m (0.0005 degrees), z6: about 440 m (0.004 degrees). Districts and divisions are
-- dissolved from the simplified ADM3 polygons, so the three levels still nest exactly.

create temp table t_u3 as
select pcode as id, parent_pcode as district_pcode, geom from src.cod_ab_shape where adm_level = 3;
create index on t_u3 using gist (geom);
create temp table t_u3_arcs as
select (ST_Dump(ST_LineMerge(ST_Union(ST_Boundary(geom))))).geom as arc from t_u3;

create temp table t_u4 as select shape_id as id, geom from t_shape;
create index on t_u4 using gist (geom);
create temp table t_u4_arcs as
select (ST_Dump(ST_LineMerge(ST_Union(ST_Boundary(geom))))).geom as arc from t_u4;

create temp table t_simple (level int, id text, z int, geom geometry, primary key (level, id, z));
insert into t_simple select 3, id, 9, geom from pg_temp.coverage_simplify('t_u3', 't_u3_arcs', 0.0005);
insert into t_simple select 3, id, 6, geom from pg_temp.coverage_simplify('t_u3', 't_u3_arcs', 0.004);
insert into t_simple select 4, id, 9, geom from pg_temp.coverage_simplify('t_u4', 't_u4_arcs', 0.0005);
insert into t_simple select 4, id, 6, geom from pg_temp.coverage_simplify('t_u4', 't_u4_arcs', 0.004);

insert into t_simple
select 2, u.district_pcode, s.z, ST_Multi(ST_Union(s.geom))
from t_simple s join t_u3 u on u.id = s.id where s.level = 3 group by u.district_pcode, s.z;

insert into t_simple
select 1, c.parent_pcode, s.z, ST_Multi(ST_Union(s.geom))
from t_simple s join src.cod_ab_shape c on c.pcode = s.id and c.adm_level = 2 where s.level = 2 group by c.parent_pcode, s.z;

insert into t_simple
select 0, 'BD', s.z, ST_Multi(ST_Union(s.geom)) from t_simple s where s.level = 1 group by s.z;

create temp table t_outline_key as
select o.place_id,
       coalesce(m.shape_id, o.pcode_v03) as id,
       case when m.shape_id is not null then 4
            else case length(o.pcode_v03) when 2 then 0 when 4 then 1 when 6 then 2 else 3 end   -- v03 ADM3 P-codes are 10 long
       end as level
from t_outline o left join t_match m on m.area_id = o.place_id;

create temp table t_outline_z as
select k.place_id, s9.geom as z9, s6.geom as z6
from t_outline_key k
left join t_simple s9 on s9.level = k.level and s9.id = k.id and s9.z = 9
left join t_simple s6 on s6.level = k.level and s6.id = k.id and s6.z = 6;

-- ---------------------------------------------------------------------------------------------
-- 5. names
-- ---------------------------------------------------------------------------------------------
-- English: where an outline came from COD-AB v03 its name is used, because v03 carries the current
-- official spellings (Chattogram, Barishal, Bogura, Jashore …) while the warehouse list still has
-- many old ones; the warehouse spelling stays as an alias. Two v03 names drop the town
-- ("Adarsha Sadar", "Sadar Dakkhin"); those get their district put back in front.
-- Pourashavas: 50-odd rows are literally "Paurashava Paurashava" and 309 have a Latin "Bangla"
-- name ("Kalia পৌরসভা"). A pourashava that carries its upazila's name, or none, takes the upazila's.

create temp table t_name as
select a.area_id,
       case
         when a.tier = 'national' then 'Bangladesh'
         when o.name_v03 is not null and a.tier <> 'national'
              and public.dm_norm(o.name_v03) ~ '^((sadar|adarsa|dakhin|daksin|utar|model) ?)+$'
           then (select dn.name_v03 from t_outline dn where dn.place_id = a.parent_id) || ' ' || o.name_v03
         when o.name_v03 is not null and a.tier <> 'national' then o.name_v03
         when a.tier = 'pourashava' and pg_temp.ukey(a.name_en) = ''
           then pg_temp.base_en(coalesce(po.name_v03, p.name_en)) || ' Paurashava'
         else btrim(regexp_replace(a.name_en, '\s+', ' ', 'g'))
       end as name_en,
       case
         when a.tier = 'national' then 'বাংলাদেশ'
         -- the one current upazila with no Bangla name in any source (1,444 works on 9 Dec 2026)
         when a.area_id = 'U-hBD100925' and a.name_bn !~ '[\u0980-\u09FF]' then 'চরফ্যাশন'
         -- a Sadar upazila whose Bangla name lacks the word sadar ("নরসিংদী" for Narsingdi Sadar,
         -- "নোয়াখালী" for Noakhali Sadar): the Bangla headline would name the town, not the upazila
         when a.tier = 'upazila' and coalesce(o.name_v03, a.name_en) ~* '\msadar$' and a.name_bn ~ '^[\u0980-\u09FF]' and a.name_bn !~ 'সদর'
           then btrim(regexp_replace(a.name_bn, '\s+', ' ', 'g')) || ' সদর'
         when a.tier = 'pourashava' and a.name_bn !~ '^[\u0980-\u09FF]' and p.name_bn ~ '^[\u0980-\u09FF]'
              and (pg_temp.ukey(a.name_en) = ''
                   or pg_temp.ukey(a.name_en) in (pg_temp.ukey(pg_temp.base_en(p.name_en)), pg_temp.ukey(pg_temp.base_en(coalesce(po.name_v03, p.name_en)))))
           then pg_temp.base_bn(p.name_bn) || ' পৌরসভা'
         else btrim(regexp_replace(a.name_bn, '\s+', ' ', 'g'))
       end as name_bn
from src.area a
left join src.area p on p.area_id = a.parent_id
left join t_outline o on o.place_id = a.area_id and o.outline_source = 'cod_ab_v03'
left join t_outline po on po.place_id = a.parent_id and po.outline_source = 'cod_ab_v03';

-- ---------------------------------------------------------------------------------------------
-- 6. the table
-- ---------------------------------------------------------------------------------------------

drop table if exists :"schema".place__build;
create table :"schema".place__build (
  place_id text primary key,
  tier text not null check (tier in ('national', 'division', 'district', 'upazila', 'city_corporation', 'pourashava', 'union')),
  parent_id text,
  district_id text,
  division_id text,
  name_bn text not null,
  name_en text not null,
  slug text not null,
  pcode text,
  pcode_v03 text,
  geom geometry(MultiPolygon, 4326),
  geom_z9 geometry(MultiPolygon, 4326),
  geom_z6 geometry(MultiPolygon, 4326),
  centre geometry(Point, 4326),
  bbox box2d,
  population int,
  area_sqkm numeric(10, 2),
  has_outline boolean not null,
  outline_source text,
  status text not null,
  successor_id text
);

with recursive up as (
  select area_id, area_id as anc, tier as anc_tier from src.area
  union all
  select up.area_id, a.parent_id, p.tier
  from up join src.area a on a.area_id = up.anc join src.area p on p.area_id = a.parent_id
),
anc as (
  select area_id,
         max(anc) filter (where anc_tier = 'district') as district_id,
         max(anc) filter (where anc_tier = 'division') as division_id
  from up group by area_id
),
pop as (
  select pcode, total::int as population from src.hdx_admin_population
),
slug0 as (
  -- A slug says where the place is: district-upazila-union. Divisions get "-division" because
  -- every division shares its name with a district.
  select a.area_id,
         case a.tier
           when 'national' then 'bangladesh'
           when 'division' then pg_temp.slugify(n.name_en) || '-division'
           when 'district' then pg_temp.slugify(n.name_en)
           when 'upazila' then pg_temp.slug_join(pg_temp.slugify(dn.name_en), pg_temp.slugify(n.name_en))
           when 'city_corporation' then pg_temp.slugify(n.name_en)
           else pg_temp.slug_join(pg_temp.slug_join(pg_temp.slugify(dn.name_en), pg_temp.slugify(pn.name_en)), pg_temp.slugify(n.name_en))
         end as slug
  from src.area a
  join t_name n on n.area_id = a.area_id
  join anc on anc.area_id = a.area_id
  left join t_name dn on dn.area_id = anc.district_id
  left join t_name pn on pn.area_id = a.parent_id
),
slug1 as (
  -- Same slug twice (two rows of one name under one parent, stale duplicate rows): current rows
  -- first, then by id, the later ones get -2, -3 …
  select s.area_id,
         s.slug || case when row_number() over w > 1 then '-' || row_number() over w else '' end as slug
  from slug0 s join src.area a on a.area_id = s.area_id
  window w as (partition by s.slug order by (a.status = 'current') desc, a.area_id)
),
shaped as (
  select o.place_id,
         o.geom,
         -- A unit squeezed out of the simplified coverage (none today) falls back to its own outline.
         coalesce(z.z9, ST_SimplifyPreserveTopology(o.geom, 0.0005)) as geom_z9,
         coalesce(z.z6, z.z9, ST_SimplifyPreserveTopology(o.geom, 0.004)) as geom_z6,
         o.outline_source, o.pcode_v03
  from t_outline o left join t_outline_z z on z.place_id = o.place_id
)
insert into :"schema".place__build
select a.area_id, a.tier, a.parent_id, anc.district_id, anc.division_id,
       n.name_bn, n.name_en, s.slug,
       coalesce(a.pcode, mp.pcode),
       sh.pcode_v03,
       sh.geom,
       sh.geom_z9,
       sh.geom_z6,
       case
         -- 6 decimals; the rounded point is used only if rounding did not push it off the outline
         when sh.geom is not null and ST_Intersects(sh.geom, ST_SnapToGrid(ST_PointOnSurface(sh.geom), 0.000001))
           then ST_SnapToGrid(ST_PointOnSurface(sh.geom), 0.000001)
         when sh.geom is not null then ST_PointOnSurface(sh.geom)
         when hc.center_lat is not null then ST_SetSRID(ST_MakePoint(round(hc.center_lon::numeric, 6)::float8, round(hc.center_lat::numeric, 6)::float8), 4326)
       end,
       Box2D(sh.geom),
       case when a.tier in ('national', 'division', 'district', 'upazila') then pop.population end,
       round((ST_Area(sh.geom::geography) / 1e6)::numeric, 2),
       sh.geom is not null,
       sh.outline_source,
       a.status, a.successor_id
from src.area a
join anc on anc.area_id = a.area_id
join t_name n on n.area_id = a.area_id
join slug1 s on s.area_id = a.area_id
left join shaped sh on sh.place_id = a.area_id
left join t_match_pcode mp on mp.area_id = a.area_id
left join pop on pop.pcode = a.pcode
-- centre of an upazila that has no outline: COD-AB v03 centre where the P-code joins (docs/DATA.md §1)
left join src.hdx_admin_unit hc on hc.edition = 'cod_ab_v03' and a.tier = 'upazila' and length(a.pcode) = 8
                               and hc.pcode = left(a.pcode, 6) || '00' || right(a.pcode, 2);

alter table :"schema".place__build
  add constraint place__build_parent_fk foreign key (parent_id) references :"schema".place__build (place_id);

create unique index place__build_slug on :"schema".place__build (slug);
create index place__build_parent on :"schema".place__build (parent_id);
create index place__build_tier on :"schema".place__build (tier);
create index place__build_pcode on :"schema".place__build (pcode);
create index place__build_geom on :"schema".place__build using gist (geom);
create index place__build_geom_z9 on :"schema".place__build using gist (geom_z9);
create index place__build_geom_z6 on :"schema".place__build using gist (geom_z6);
create index place__build_centre on :"schema".place__build using gist (centre);
analyze :"schema".place__build;
