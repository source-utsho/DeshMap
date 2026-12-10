-- Which BPPA award report or e-GP award each AIIB / IsDB record is about (engine build). ADB rows
-- are not copied: ADB data is non-commercial and stays out until the owner rules.
select source_table, source_key, bank, target_table, target_key, tier, how, n_candidates
from public.mdb_award_link
where bank <> 'ADB'
