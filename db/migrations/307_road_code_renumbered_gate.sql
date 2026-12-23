-- Method 1, renumbered codes (docs/LOCATE.md method 1 "Renumbered codes", card B5b): a title's LGED road
-- code that LGED's 2014 road map numbers N+k (k 1 to 60, same upazila prefix and class) is drawn on that
-- road when exactly one such road's name agrees with the citing item (two of its ends found, at most
-- one missing, never its first or last) and the title's item that cites the code is clear (etl/build/36_locate.sql,
-- bld.road_renum). Its own gate, apart from road_cited: the rows are drawn by
-- name with a code that is not the title's own, so they are measured on their own. It starts closed and
-- opens like every other gate, on a passing app.loc_gate_eval of itself (trigger app.loc_gate_guard,
-- migration 300), recorded by etl/build/loc_gate_eval.sh: a hand read of 100 or more seeded would-draw
-- rows, "the line is the road the title names", at least 95%, unclear counted as no.
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('road_code_renumbered', 1, '{"test":"hand_read_100","precision":0.95,"n_min":100}', 'migration 307',
   'LGED road IDs cited in titles that the 2014 road map numbers N+k: drawn by the road''s name (two ends found, at most one missing, never the first or last), the code only says where to look');
