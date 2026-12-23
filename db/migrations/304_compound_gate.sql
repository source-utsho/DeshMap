-- Method 10 (docs/LOCATE.md "Method 10 — compounds"): a work placed at the government compound its
-- title names (a district's DC office, judge court, jail, circuit house, police lines or hospital,
-- an upazila's health complex or parishad, a medical college, a named Dhaka compound), at the one
-- OpenStreetMap feature of gz.compound (etl/gz/build_compound.sql; etl/build/37_compound.sql). The
-- gate starts closed and opens like every other, on a passing app.loc_gate_eval of itself (trigger
-- app.loc_gate_guard, migration 300): 100 or more matches read by hand, 95% of them inside the
-- compound the title means, and no more than 5% of the back-test's works with a typed pin more than
-- 500 m from the compound (detail.typed_conflict, judged by etl/build/loc_gate_eval.sh).
-- In the location range (300-349); method numbers now go to 10.
alter table app.loc_gate drop constraint loc_gate_method_no_check;
alter table app.loc_gate add constraint loc_gate_method_no_check check (method_no between 0 and 10);

insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('compound', 10, '{"test":"hand_read_100","precision":0.95,"n_min":100,"typed_conflict_max":0.05}', 'migration 304',
   'works whose title names a government compound of their district: a pin at the compound''s one mapped feature (evidence site_compound)');
