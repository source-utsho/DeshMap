-- Method 11, LGED's urban schemes (docs/LOCATE.md "Method 11 — LGED urban schemes", card LG1): a
-- record whose package number is a package of LGED's urban programme (LGCRRP) gets, under its work,
-- each scheme drawing the town's engineer made on the programme's site that passes the three-part
-- check (etl/build/37_lgcrrp.sql). The gate starts closed and opens like every other, on a passing
-- app.loc_gate_eval of itself (trigger app.loc_gate_guard, migration 300), recorded by
-- etl/build/loc_gate_eval.sh: a fresh read of 200 would-draw (work, scheme) pairs, seeded
-- (etl/build/lgcrrp_sample.sql), "the drawing is this work's site", unclear counted as no, at least
-- 95% and a Wilson lower bound of at least 92% (with 200 read, 192 or more). "tiers" names the photo
-- tiers drawn (etl.lgcrrp_photo_tier): A only, a photo of the engineer's within 100 m of the drawing;
-- B, C and D are measured and not drawn until a later migration names them, each on a read of its own.
-- In the location range (300-349); method numbers now go to 11.
alter table app.loc_gate drop constraint loc_gate_method_no_check;
alter table app.loc_gate add constraint loc_gate_method_no_check check (method_no between 0 and 11);

insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('lgcrrp_scheme', 11,
   '{"test":"hand_read_200","precision":0.95,"wilson_lo":0.92,"n_min":200,"tiers":["A"],"sample":"etl/build/lgcrrp_sample.sql, a seeded 200 of the would-draw pairs"}',
   'migration 310',
   'LGED urban programme (LGCRRP) scheme drawings of the record''s own package, passing the three-part check, photo tier A');
