-- Place of work per record, one row per kind + record_id + place_seq.
-- Dropped: reader_version (bookkeeping).
select kind, record_id, place_seq, n_places, precision, evidence, confidence, area_id,
       district_area_id, district_en, upazila_area_id, upazila_en, union_area_id, road_code,
       road_in_map, lat, lon, matched_words, conflict, office_district_area_id,
       office_district_en, differs_from_office, office_name, read_at
from public.work_location
