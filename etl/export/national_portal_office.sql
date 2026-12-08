-- The list of division / district / upazila / union portal sites, one row per site.
-- Dropped: record (raw JSON; the union's BBS code and names are taken from it), cluster_id,
-- source_path, source_sha256, row_no (bookkeeping).
select level, office_id, portal_row_id, subdomain, parent_id, title_en, title_bn,
       office_type_code, division_bbs, division_en, district_bbs, district_en, upazila_bbs,
       upazila_en, record->'union'->>'bbs_code' as union_bbs,
       record->'union'->>'title_en' as union_en, record->'union'->>'title_bn' as union_bn,
       loaded_at
from public.national_portal_office
