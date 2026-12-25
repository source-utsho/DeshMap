-- Audited footprints of researched contracts (card RF1; the sources lane's card S23): one row per
-- finding "this contract's site is here", with how the reader knows and the blind audit's findings.
-- The warehouse reloads the table at each reading checkpoint; row ids are stable and a dropped row
-- stays with in_latest_file false, so copying it whole every night is the simplest correct thing
-- (2,382 rows not held on 25 Dec 2026, and growing). Read by location method 12 (RF2 on); nothing
-- here is shown or handed on as it is (docs/specs/researched-footprints/SPEC.md sections 12, 13).
-- Held rows (they rest on a resettlement or social document and wait for the owner) are not copied
-- at all (decision D2); etl/load/researched_footprint.sql refuses a file that holds one.
-- Left out, free text (agreed with the sources lane, 25 Dec 2026 12:05; DeshMap reads names from its
-- own tables by id): tie_quote, label, audit_note, quote_address, held_reason, licence_note,
-- earlier_tender_or_package (re-tender rows never draw), pt_upazila_name, pt_union_name,
-- near_nsdi_name, near_dghs_name, near_osm_name, near_overture_name, near_sitelist_name,
-- near_admin_centre_what.
-- source_url is not copied either: on 25 Dec 2026, 581 of the 2,382 rows held words there (a reader's
-- "warehouse <table> <column> <id> (...)" or a sentence), not a web address, and the warehouse's
-- person screen does not read that column. Only the host name of a web address is copied
-- (source_host, empty for anything else), which is all the document kind needs (PLAN decision 11).
-- The host must have a dot and end at / ? # : or the end, so "https://see the notice of ..." or
-- "http://<a name>" gives nothing rather than the first word.
-- Never select *: a new warehouse column is never copied without a card.
select row_id, batch, work_id, record_id, record_tie_basis, tender_id, package_no, tender_ids_all,
       package_nos_all, class, footprint_class, reader_kind, lon, lat, stated_as, printed_decimals,
       list_name, list_id, km_from, km_to, source_type,
       substring(lower(source_url) from '^https?://(?:[^/?#@ ]*@)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:[/?#:]|$)') as source_host,
       quote_withheld, reader_confidence, audit_quote, audit_ties, audit_position, audit_inside,
       audit_usable, held, retender, coarse_kind, pt_upazila_id, pt_union_id, work_upazila_ids,
       pt_in_work_upazila, near_nsdi_m, near_nsdi_id, near_dghs_m, near_dghs_id, near_osm_m,
       near_osm_id, near_overture_m, near_overture_id, near_sitelist_m, near_sitelist_id,
       shared_point_n, near_admin_centre_m, line_crosses_work_upazila, value_crore,
       best_precision_today, prepared_at, lon_num, lat_num, in_latest_file, first_loaded_at,
       loaded_at, source_file_sha256, parser
from public.researched_footprint
where not held
