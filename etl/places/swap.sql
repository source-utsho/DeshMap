-- Puts the freshly built tables in place of the live ones, in one transaction, so a reader sees
-- either the old set or the new set. psql variable: schema.
--
-- DROP ... CASCADE also removes views and foreign keys that other tables hold on the old place
-- tables (not those tables themselves). Anything that needs such a constraint must add it again
-- after the place step has run.

\set ON_ERROR_STOP on
set client_min_messages = warning;
select set_config('places.schema', :'schema', false) \gset

begin;

drop table if exists :"schema".road cascade;
drop table if exists :"schema".road_unit cascade;
drop table if exists :"schema".place_alias cascade;
drop table if exists :"schema".place cascade;

alter table :"schema".place__build rename to place;
alter table :"schema".place_alias__build rename to place_alias;
alter table :"schema".road__build rename to road;
alter table :"schema".road_unit__build rename to road_unit;

-- Indexes and constraints lose the __build part of their names too.
do $$
declare r record; s text := current_setting('places.schema');
begin
  for r in select indexname from pg_indexes where schemaname = s and indexname like '%\_\_build%' loop
    execute format('alter index %I.%I rename to %I', s, r.indexname, replace(r.indexname, '__build', ''));
  end loop;
  for r in select c.conname, t.relname
             from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
            where n.nspname = s and c.conname like '%\_\_build%' loop
    execute format('alter table %I.%I rename constraint %I to %I', s, r.relname, r.conname, replace(r.conname, '__build', ''));
  end loop;
end $$;

comment on table :"schema".place is
  'Every place in the warehouse place list (place_id = area_id), with outline where one is known. Built by etl/places/run.sh; never edit by hand. See docs/DATA.md "Places as built".';
comment on column :"schema".place.geom is 'Full-resolution outline (COD-AB v03 for division/district/upazila/city corporation, geoBoundaries ADM4 for union/pourashava). Null when no outline.';
comment on column :"schema".place.geom_z9 is 'Outline simplified to about 55 m with shared borders kept shared; for zooms up to about 10.';
comment on column :"schema".place.geom_z6 is 'Outline simplified to about 440 m with shared borders kept shared; for zooms up to about 7.';
comment on column :"schema".place.centre is 'A point guaranteed inside the outline (for flying the map and labels), or the COD-AB centre for an upazila without outline. Never a place to put a pin for a work.';
comment on column :"schema".place.pcode is 'P-code in the COD-PS 2020 scheme (4/6/8/10 characters by level), as in the warehouse; for a matched union the 2020 ADM4 code.';
comment on column :"schema".place.pcode_v03 is 'P-code of the COD-AB v03 shape used as outline (division, district, upazila, city corporation).';
comment on column :"schema".place.population is '2022 census (HDX COD-PS) by P-code: national, division, district, upazila. Null elsewhere.';
comment on column :"schema".place.status is 'From the warehouse: current, or why the row is not a live unit (dissolved, converted, reclassified, duplicate, contested, unexplained).';
comment on table :"schema".place_alias is
  'Names and spelling variants of places, normalised with public.dm_norm. alias_norm is not unique across places. Built by etl/places/run.sh.';
comment on table :"schema".road is
  'Every LGED road code in src.lged_road_segments, one merged line per road_code (docs/DATA.md "Places as built"; docs/LOCATE.md method 1), and the roads of the 2014 file''s uncoded units under a lged2014: key (code_basis none / derived; docs/LOCATE.md "Roads of the uncoded upazilas"). Built by etl/places/run.sh.';
comment on column :"schema".road.code_basis is
  'file: road_code is the 2014 file''s LGED code. none: a road of an uncoded unit, road_code is a DeshMap key, not an LGED ID. derived: such a road whose unit step 36 gave a prefix (code_derived); used only while the gates road_code_derived / road_named_uncoded say so.';
comment on column :"schema".road.code_refused is
  'Step 36: why a road of basis none has no derived code: the unit''s status (unit_split, titles_cite_another_prefix, …), line_outside_unit_upazila (under half its line, unit_share, lies in the unit''s upazila), no_code, code_of_a_file_road.';
comment on table :"schema".road_unit is
  'The 2014 LGED road file''s (district, upazila) units: where their segments lie, the census prefix, and (step 36) the prefix the titles cite and whether the unit''s roads get a derived code (card RD1).';

commit;
