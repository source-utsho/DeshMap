-- LGED's urban programme schemes (LGCRRP MIS, card LG1): one row per scheme, with the line or the
-- marker the town's own engineer drew on the programme's site. The site closes on 31 Dec 2026; the
-- warehouse copied its public town pages once, privately, on 25 Dec 2026, so the table is frozen
-- (copying it every night is the simplest correct thing: 7,945 rows). Read by location method 11
-- (lgcrrp_scheme, etl/build/37_lgcrrp.sql): a record whose package number is a scheme package
-- gets each scheme drawing that passes the three-part check. The site states no licence: licence
-- lgcrrp-mis, a private matching aid; the rows and the geometry never leave DeshMap (no file, no
-- API), the lines are drawn on the site only.
-- Left out: scheme_status and is_road_map (the site's codes; it does not say what they mean),
-- contracted_amount_given and scheme_length_given (the text forms of contracted_amount_bdt and
-- scheme_length_m), lon/lat and the min/max box (read from the drawing itself), source_file,
-- page_sha256, parser, load_id (bookkeeping). The table has no staff, contractor or remark fields.
select scheme_id, unit_id, unit_name, district_id, district_name, division_id, division_name,
       package_id, package_name, scheme_name, sector, sub_sector, work_type,
       contracted_amount_bdt, agreement_date, commencement_date, planned_completion_date,
       actual_completion_date, length_unit, scheme_length_m, map_length_m, drawn_m,
       geo_tags_correct, lines::text as lines, markers::text as markers, n_lines, n_markers,
       in_bangladesh_box,
       photo_before, photo_before_lat, photo_before_lon, photo_before_taken_at,
       photo_during, photo_during_lat, photo_during_lon, photo_during_taken_at,
       photo_final, photo_final_lat, photo_final_lon, photo_final_taken_at
from public.lgcrrp_scheme
