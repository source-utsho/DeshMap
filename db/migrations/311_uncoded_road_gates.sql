-- The roads of LGED's 2014 road file that carry no road codes (card RD1; docs/LOCATE.md "Roads of the
-- uncoded upazilas"): 88 units, whole upazilas, are in the road map under a key that is no LGED ID
-- (etl/places/build_road.sql); step 36 gives the roads of a unit whose prefix the titles confirm a
-- derived code (etl.road_unit_status, etl.road_code_derived). Two gates, both closed, because the
-- two uses rest on different things:
--   road_code_derived   method 1: a title's cited code looked for among such a unit's roads by the
--                       derived number (serial 0 to 60 higher), drawn only when one road's name
--                       agrees firmly with the citing item (etl/build/36_locate.sql, bld.road_derived).
--                       Rests on the derived prefix, which nothing has read yet.
--   road_named_uncoded  method 9: these roads in the name-in-title links of their upazila, and drawn
--                       as method 9 draws (etl/build/52_work_road.sql). Needs no number at all, but
--                       these roads were never part of what road_named's gate measured.
-- Bar for each: a hand read of 200 or more seeded would-draw rows, "the line is the road the title
-- names", at least 95% with unclear counted as no, and the Wilson lower bound of that share at least
-- 0.92 (about 192 of 200). They open like every gate, on a passing app.loc_gate_eval of themselves
-- (trigger app.loc_gate_guard, migration 300), recorded by etl/build/loc_gate_eval.sh, which judges
-- wilson_lo_min when a threshold names it.
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('road_code_derived', 1, '{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo_min":0.92}', 'migration 311',
   'LGED road IDs cited in titles, looked for among the roads of an upazila the 2014 road map gives no codes, by a number DeshMap derived: drawn only by the road''s name (two ends found, at most one missing, never the first or last)'),
  ('road_named_uncoded', 9, '{"test":"hand_read_200","precision":0.95,"n_min":200,"wilson_lo_min":0.92}', 'migration 311',
   'the roads of the upazilas the 2014 road map gives no codes, in the road-named-in-the-title links and lines (method 9) of their upazila');
