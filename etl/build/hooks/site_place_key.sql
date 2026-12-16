-- The key of a site (a pin or a road line) that citizens' answers are about (docs/LOCATE.md
-- "Method 8"). The same rule as src/lib/contrib/confirm.ts placeKey(), which the work page and the
-- capture flow use; src/lib/contrib/confirm.int.test.ts checks the two agree on live pub rows.
-- A pin's key is its point in micro-degrees, read from the same 6-decimal GeoJSON the page gets, so
-- a pin that moves in a later build is a new site and earlier answers stop counting for it.
-- Not run by build.sh on its own (no NN_ prefix): 36_locate.sql includes it (docs/handoff/41-x4-capture.md).
create or replace function etl.site_place_key(p_precision integer, p_feature_id text, p_road_code text,
                                              p_stretch int4range, p_geom geometry, p_citizen_id text default null)
  returns text language sql immutable parallel safe
as $$
  select case
    when p_precision is null or p_precision not in (1, 2) then null
    when p_citizen_id ~ '^\d{1,16}$' then 'citizen:' || p_citizen_id
    when p_feature_id ~ '^[a-z][a-z0-9_]*:\S{1,120}$' then p_feature_id
    when p_precision = 2 and p_road_code ~ '^[A-Za-z0-9-]{1,40}$' and p_stretch is not null and not isempty(p_stretch)
      then 'stretch:' || p_road_code || ':' || lower(p_stretch) || '-' || (upper(p_stretch) - 1)
    when p_precision = 2 and p_road_code ~ '^[A-Za-z0-9-]{1,40}$' then 'road:' || p_road_code
    when p_precision = 1 and p_geom is not null and geometrytype(p_geom) = 'POINT'
      then 'typed:' || round(((st_asgeojson(p_geom, 6)::json -> 'coordinates') ->> 0)::numeric * 1000000)::bigint
             || ':' || round(((st_asgeojson(p_geom, 6)::json -> 'coordinates') ->> 1)::numeric * 1000000)::bigint
  end
$$;
