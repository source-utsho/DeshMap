-- Method 9 (docs/LOCATE.md "Method 9 — road named in the title"): a work linked to an LGED road of its
-- upazila because its title names two of the road's rare ends (etl/build/52_work_road.sql,
-- pub.work_road). The link is a candidate: nothing is drawn from it. The camera (card 1b) lists such
-- works beside a road only while this gate is on; it starts closed and opens like every other gate,
-- on a passing app.loc_gate_eval of itself (trigger app.loc_gate_guard, migration 300): here links
-- read by hand, "the title names this road", unclear counted as no.
-- In the location range (300-349) below its top, which 349 took; method numbers now go to 9.
alter table app.loc_gate drop constraint loc_gate_method_no_check;
alter table app.loc_gate add constraint loc_gate_method_no_check check (method_no between 0 and 9);

insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('road_named', 9, '{"test":"hand_read_50","precision":0.9,"n_min":50}', 'migration 302',
   'works whose title names an LGED road of their upazila by two rare ends (pub.work_road, basis named): listed beside the road, never drawn');
