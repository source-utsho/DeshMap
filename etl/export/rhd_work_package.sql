-- RHD work packages drawn on RHD's own GIS (layer PMP_All, card W8): each row is one stretch of
-- an RHD road that one e-GP package covers, with the package number as printed. Read by location
-- method 6a (rhd_package). Only rows with a package number: a row without one cannot be matched.
-- The geometry is RHD's drawing (GeoJSON text here, a PostGIS geometry after the copy); it is
-- licence rhd-gis, shown on a work's page and the map but never in a bulk file or the API.
-- Left out: contractor (a firm's name the location engine does not need), attributes (the whole
-- raw ArcGIS row), service, layer_id, zone, road_name, work_type, work_status, fiscal_year,
-- length_number (not read by any method), page_sha256, page_lake_file, raw_store_path, parser,
-- load_id, pass_id, way_in (bookkeeping).
select layer_name, objectid, package_no, package_key, road_no, start_chainage_km,
       end_chainage_km, division, geometry::text as geometry, geometry_type, in_bangladesh_box,
       fetched_at
from public.rhd_work_package
where layer_name = 'PMP_All' and package_key is not null
