-- The gold set: site works whose true place is established independently of any one location method
-- (docs/LOCATE.md "Gates", "The gold set"; card K5). Typed GPS pins agree with each other only 63-81%
-- of the time, so a gate measured on typed pins alone cannot show 95%; the gold set is what the
-- methods are measured on instead. Never edit this file once applied; add a new one.
--
-- Why in `app`: `pub` and `gz` are rebuilt and swapped whole; the truth about a work's place must
-- survive both and keep its history. Rows refer to the work by the record_id of its anchor record
-- (stable across rebuilds) and to gazetteer features by feature_id text inside `sources`, never by
-- a `pub` or `gz` key and never with a foreign key into them.
--
-- Licence: a geometry taken from an OpenStreetMap feature is ODbL. It stays in the database: no file
-- in the repository holds gold coordinates (scripts/loc-gold.ts writes lists to a scratch folder).

-- The first app table with a geometry: deshmap has PostGIS from the pub build, deshmap_test (which the
-- integration tests migrate) did not.
create extension if not exists postgis;

create table app.loc_gold (
  gold_id      bigint generated always as identity primary key,
  record_id    text not null unique check (record_id ~ '^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$'),
  -- the stratum the work was drawn from (src/lib/loc/gold.ts goldClass)
  asset_class  text not null check (asset_class in (
                 'road', 'bridge', 'education', 'health', 'government', 'embankment', 'water', 'market',
                 'religious', 'other')),
  -- the true place: a point (an institution, a bridge) or a line (an LGED road), EPSG 4326
  geom         geometry not null check (st_srid(geom) = 4326
                 and geometrytype(geom) in ('POINT', 'LINESTRING', 'MULTILINESTRING')),
  -- a method's placement within this many metres of geom counts as right
  tolerance_m  integer not null check (tolerance_m between 10 and 2000),
  -- how the truth was established, strongest first:
  --   typed_and_feature  a typed pin that passes every pin check lies within 150 m of an independently
  --                      mapped feature (OSM, LGED education survey) whose name the title writes, and
  --                      inside the union the title names; geom is the feature's point
  --   road_id_and_name   the LGED road ID the title cites and the road's name in the title both agree
  --                      with one LGED road line; geom is that line
  --   reader             no typed pin; a reader read the record and the mapped features and exactly one
  --                      feature fits; geom is that feature's point
  basis        text not null check (basis in ('typed_and_feature', 'road_id_and_name', 'reader')),
  -- what the truth rests on: feature ids, the typed pin's distance to the feature, the road code, ...
  sources      jsonb not null,
  checked_by   text not null check (checked_by in ('rule', 'reader', 'field')),
  -- the seed of the sampling that drew the row (rank = md5('<seed>:<class>:<record_id>'))
  seed         text not null check (char_length(seed) between 1 and 80),
  -- 'holdout': gates are measured on these only; 'dev': rule-tuning cards may look at these.
  -- Assigned by a seeded hash, half of each class to each (src/lib/loc/gold.ts goldSplit).
  split        text not null check (split in ('dev', 'holdout')),
  note         text check (char_length(note) <= 300),
  created_at   timestamptz not null default now()
);
create index loc_gold_class on app.loc_gold (asset_class, split);
create index loc_gold_geom on app.loc_gold using gist (geom);

comment on table app.loc_gold is
  'Gold set: works whose true place is known independently (typed pin + named feature, LGED road ID + name, '
  'or a reader); location methods are measured against its holdout half (docs/LOCATE.md "The gold set"). '
  'Never rebuilt. OSM-derived geometry: ODbL, never exported.';
comment on column app.loc_gold.record_id is 'The anchor record of the work (pub.work.anchor_record_id at drawing time).';
comment on column app.loc_gold.tolerance_m is 'A placement within this many metres of geom counts as right.';
comment on column app.loc_gold.split is 'holdout = gates are measured here; dev = rule tuning may look here. Seeded hash, half per class.';
