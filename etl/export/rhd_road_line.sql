-- RHD's national road lines with chainage (layer Highway_info_from_field_2025, card W8c): each row
-- is one stretch of one N/R/Z road from start_chainage_km to end_chainage_km, the stretches of a
-- road following each other. Read by location method 6b (rhd_stretch): a work's "km X-Y" on road
-- R is cut out of these lines. Only this layer: it is the one that carries chainage on every row.
-- The geometry is licence rhd-gis (never in a bulk file or the API).
-- Rows without a road number (a bypass drawn by name only) are left out: no method can read them.
-- Left out: the other layers of public.rhd_road_line (no chainage, or a second drawing of the
-- same roads), service, zone, start_place, end_place (empty), attributes (the raw row) and the
-- bookkeeping columns.
select layer_name, objectid, road_no, road_name, road_category, start_chainage_km,
       end_chainage_km, length_km, drawn_km, division, geometry::text as geometry, geometry_type,
       in_bangladesh_box, fetched_at
from public.rhd_road_line
where layer_name = 'Highway_info_from_field_2025' and road_no is not null
