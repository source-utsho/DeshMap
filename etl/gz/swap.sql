-- gz runner, step 4: gz_next becomes gz in one transaction (the previous gz is dropped). The
-- nightly build only reads gz; nothing outside gz depends on its tables (step 36 copies what it uses).
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '2min';
drop schema if exists gz_old cascade;
create schema if not exists gz;
alter schema gz rename to gz_old;
alter schema gz_next rename to gz;
drop schema gz_old cascade;
commit;
select source_id, n_rows, licence, geometry_publishable, coords_gate from gz.source order by 1;
