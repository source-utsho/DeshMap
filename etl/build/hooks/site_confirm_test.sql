-- A self-contained test of etl.apply_site_confirm() (site_confirm.sql), in one transaction that is
-- rolled back. Run it against a database that has `app` migrated (142 included) and PostGIS but no
-- build schemas — never against `deshmap` (it creates bld, pub_next and etl and drops nothing else):
--   docker cp etl/build/hooks/. deshmap-pg:/tmp/x4hooks/ && docker exec deshmap-pg psql -X -q -U deshmap -d deshmap_x4 -f /tmp/x4hooks/site_confirm_test.sql
--   (scripts/x4-scratch-db.sh create first; \ir needs the files side by side, hence the copy)
-- Prints "site_confirm_test: ok" or stops at the first failed check.
\set ON_ERROR_STOP 1
begin;
create schema bld;
create schema pub_next;
create schema etl;
\ir site_place_key.sql
\ir site_confirm.sql

create table pub_next.record (record_id text primary key, work_id bigint);
insert into pub_next.record values ('T-9100000001', 1), ('T-9100000002', 1), ('T-9100000003', 2), ('T-9100000004', 3);
create table bld.record_place (record_id text, precision smallint, place_id text, geom geometry(Geometry, 4326), road_code text,
  evidence text, source text, method text, feature_id text, stretch_m int4range, how jsonb);
insert into bld.record_place values
  ('T-9100000001', 1, 'UN-1', st_setsrid(st_point(90.4, 23.8), 4326), null, 'gps_text', 'title_gps', 'typed_coords', null, null, '{"method":"typed_coords"}'),
  ('T-9100000003', 1, 'UN-2', st_setsrid(st_point(90.5, 23.9), 4326), null, 'gps_confirmed', 'warehouse', null, null, null, null),
  ('T-9100000003', 4, 'U-2', null, null, 'upazila_in_text', 'title_text', null, null, null, null),
  ('T-9100000004', 2, null, st_setsrid(st_makeline(st_point(90.6, 23.7), st_point(90.61, 23.7)), 4326), '152334057', 'road_cited', 'title_text', 'road_cited', null, '[1100,2100)', null);

-- people (device identities) and their approved answers
insert into app.identity (identity_id) select 'x4test' || lpad(g::text, 16, '0') from generate_series(1, 6) g;
-- work 1: two yes through two different records of the work -> confirmed
insert into app.contribution (kind, record_id, identity_id, status, moderated_at, moderated_by, place_key, answer) values
  ('confirm', 'T-9100000001', 'x4test0000000000000001', 'approved', now(), 't', 'typed:90400000:23800000', 'yes'),
  ('confirm', 'T-9100000002', 'x4test0000000000000002', 'approved', now(), 't', 'typed:90400000:23800000', 'yes'),
-- work 2: two no -> disputed
  ('confirm', 'T-9100000003', 'x4test0000000000000003', 'approved', now(), 't', 'typed:90500000:23900000', 'no'),
  ('confirm', 'T-9100000003', 'x4test0000000000000004', 'approved', now(), 't', 'typed:90500000:23900000', 'no'),
  ('confirm', 'T-9100000003', 'x4test0000000000000005', 'approved', now(), 't', 'typed:90500000:23900000', 'yes'),
-- work 3: a stretch, one no and one pending yes -> review, nothing changes
  ('confirm', 'T-9100000004', 'x4test0000000000000006', 'approved', now(), 't', 'stretch:152334057:1100-2099', 'no');
insert into app.contribution (kind, record_id, identity_id, place_key, answer) values
  ('confirm', 'T-9100000004', 'x4test0000000000000001', 'stretch:152334057:1100-2099', 'yes');

-- the keys of the rows
do $$ begin
  if (select string_agg(etl.site_place_key(precision, feature_id, road_code, stretch_m, geom), ' ' order by record_id, precision) from bld.record_place)
     is distinct from 'typed:90400000:23800000 typed:90500000:23900000 stretch:152334057:1100-2099' then
    raise exception 'keys: %', (select string_agg(coalesce(etl.site_place_key(precision, feature_id, road_code, stretch_m, geom), '-'), ' ' order by record_id, precision) from bld.record_place);
  end if;
end $$;

-- gate closed: counted, nothing changed
select * from etl.apply_site_confirm();
do $$ begin
  if (select count(*) from bld.site_confirm) <> 3 then raise exception 'tally rows'; end if;
  if exists (select 1 from bld.record_place where how ? 'confirm' or evidence = 'site_disputed') then raise exception 'changed with the gate closed'; end if;
end $$;

-- gate open (a passing measurement, as the guard demands)
with e as (insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, passed, note) values ('citizen_confirm', 'site_confirm_test', 1, 1, true, 'test') returning eval_id)
update app.loc_gate set enabled = true, last_eval_id = (select eval_id from e), changed_by = 'site_confirm_test' where method = 'citizen_confirm';
select * from etl.apply_site_confirm();
do $$ declare r record; begin
  select * into r from bld.record_place where record_id = 'T-9100000001';
  if r.precision <> 1 or r.geom is null or r.how -> 'confirm' ->> 'state' <> 'confirmed' or (r.how -> 'confirm' ->> 'yes')::int <> 2 or r.how ->> 'method' <> 'typed_coords' then
    raise exception 'confirmed row: %', row_to_json(r);
  end if;
  select * into r from bld.record_place where record_id = 'T-9100000003' and evidence = 'site_disputed';
  if r is null or r.precision <> 6 or r.geom is not null or r.place_id is not null or r.how -> 'confirm' ->> 'was' <> 'gps_confirmed' or r.method <> 'citizen_confirm' then
    raise exception 'disputed row: %', row_to_json(r);
  end if;
  if not exists (select 1 from bld.record_place where record_id = 'T-9100000003' and precision = 4) then raise exception 'area row lost'; end if;
  select * into r from bld.record_place where record_id = 'T-9100000004';
  if r.precision <> 2 or r.how is not null or r.evidence <> 'road_cited' then raise exception 'review row changed: %', row_to_json(r); end if;
  if (select outcome from bld.site_confirm where work_id = 3) <> 'review' then raise exception 'review outcome'; end if;
end $$;
select 'site_confirm_test: ok' as result;
rollback;
