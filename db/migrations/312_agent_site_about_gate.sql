-- Method 7, "about here" (docs/specs/about-here/SPEC.md, card AH1; owner 25 Dec 2026): a work whose
-- institution two independent readers agreed on, where only one list gives that institution's
-- position, may show an "about here" marker at that list's own point. A marker, never a pin: the
-- work keeps its P3/P4 place. Exact reader pins stay behind `agent_site`, which this does not touch.
--
-- The gate starts closed and opens like every other, on a passing app.loc_gate_eval of itself
-- (trigger app.loc_gate_guard, migration 300), recorded by etl/build/loc_gate_eval.sh. The bar is the
-- pre-registered read of SPEC section 9: 200 or more seeded would-draw markers, each read by two
-- fresh readers, right only when both say "this is the institution" and "nothing puts the work
-- elsewhere"; at least 95% right with a Wilson lower bound of at least 0.92 (192 of 200); and, per
-- list, at least 30 read (stratum_n_min) and at most 2 wrong (stratum_wrong_max), judged from the
-- eval's detail.strata ({"nsdi": {"n": 140, "wrong": 1}, ...}), which must cover exactly the lists
-- below and add up to the totals.
--
-- "lists" says which lists may draw a marker (etl.about_list_ok reads it): NSDI, OpenStreetMap and
-- DGHS's located facilities (SPEC decision D1, default in). Leaving DGHS out later is one update of
-- this threshold by a new migration, not a code change. DeshMap's own pins (deshmap_pin) and LGED's
-- school survey (lged_edu) never draw one, whatever this says. method_no 7 is inside the check
-- (0-11 since migration 310). In the location range (300-349).
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('agent_site_about', 7,
   '{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo":0.92,"stratum_n_min":30,"stratum_wrong_max":2,"lists":["nsdi","osm","dghs_loc"]}',
   'migration 312',
   'about here: two readers agreed on the institution, one list places it; a marker at the list''s point, never a pin (owner 25 Dec 2026)');
