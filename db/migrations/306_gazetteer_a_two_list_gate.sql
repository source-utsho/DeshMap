-- Method 3, tier A (docs/LOCATE.md "The two-list rule"): since K2 (24 Dec 2026) a named-institution
-- match is a pin only when two independent lists (OpenStreetMap, NSDI) put a fitting institution
-- within 150 m of each other; one list alone gives an "about here" hint, never a pin. The bar of
-- migration 300 (a 300-case back-test against typed pins) cannot measure that rule: typed pins sit on
-- mosques and roads far more than on the schools and clinics this method places, and the gold set's
-- holdout holds 15 such works. The owner ruled on 24 Dec 2026 (~00:50) that the gate opens on a hand
-- read of 100 or more accepted two-list pins, at least 97% of them at the institution the title names.
-- The gate still opens only on a passing app.loc_gate_eval of itself (trigger app.loc_gate_guard,
-- migration 300), recorded by etl/build/loc_gate_eval.sh. Tier B keeps its bar of migration 300.
update app.loc_gate
   set threshold = '{"test":"hand_read_100","precision":0.97,"n_min":100,"rule":"two_list_150m"}',
       changed_by = 'migration 306',
       note = 'named institution, tier A: a pin only where OSM and NSDI agree within 150 m (owner ruling 24 Dec 2026: hand read of 100)'
 where method = 'gazetteer_a';
