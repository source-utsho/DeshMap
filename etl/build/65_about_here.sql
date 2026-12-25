-- Step 65: "about here" markers (docs/specs/about-here/SPEC.md): works at an institution two readers
-- agreed on and only one list places. A marker is a row of its own beside the work, never a row of
-- work_place and never a precision: the work keeps its shaded place, its badge and its counts.
--
-- After step 60, since a marker never stands beside a pin or a line (step 52 draws the last ones) nor on
-- a purchase (site_kind, step 50). The rules are etl.about_rows (00_rules.sql); it stops the build when
-- step 30's bld.place_centre is empty.
--   bld.about_would       every marker the rules allow, whatever the gate says: the measured read
--                         samples it and the nightly counts it. Never served.
--   pub_next.work_about   the same rows, only while the gate agent_site_about is on. Always made, so
--                         that pub always has it; empty while the gate is closed.

drop table if exists pub_next.work_about;
create table pub_next.work_about (
  work_id     bigint not null,                  -- pub.work.work_id
  part        smallint not null,                -- 0: the work names one institution; else 1..n_parts
  n_parts     smallint not null,
  record_id   text not null,                    -- the record the readers read (the lowest, when several agree)
  feature_id  text not null,                    -- '<source>:<id>' in gz; never shown
  list        text not null,                    -- nsdi, osm or dghs_loc
  licence     text not null,
  geom        geometry(Point, 4326) not null,   -- the list's own point, never moved
  place_id    text not null,                    -- the work's union or upazila the marker lies in (for counts)
  union_id    text,
  upazila_id  text,
  district_id text,
  how         jsonb not null,                   -- no coordinate and no feature id
  primary key (work_id, part)
);

drop table if exists bld.about_would;
create table bld.about_would (like pub_next.work_about including all);
insert into bld.about_would select * from etl.about_rows('pub_next.loc_candidate');

insert into pub_next.work_about
select * from bld.about_would
 where coalesce((select enabled from app.loc_gate where method = 'agent_site_about'), false);
create index work_about_geom on pub_next.work_about using gist (geom);
analyze bld.about_would;
analyze pub_next.work_about;

\echo step 65 about here: would-draw markers by list, and markers published (only while agent_site_about is on)
select w.list, count(*) as would_markers, count(distinct w.work_id) as would_works, count(a.work_id) as published
  from bld.about_would w left join pub_next.work_about a using (work_id, part) group by 1 order by 1;
