-- Method 6, RHD roads on RHD's own map (docs/LOCATE.md method 6, card K7). The warehouse now copies
-- RHD's GIS (W8: rhd_work_package, RHD's map of works; rhd_road_line, its field road layer with km
-- chainage), so method 6 no longer needs OpenStreetMap refs. Two ways in, each behind its own gate:
--   rhd_package (new): a record whose package number is a package RHD draws gets that drawing
--     (etl/build/37_rhd.sql, bld.rhd_pkg_judged). The record and the drawing share an exact key, so
--     the bar is high: a hand read of every would-draw row, or a seeded 100 of them when there are
--     more, "the line is the road work the title names", at least 97%, unclear counted as no.
--     (No n_min: today about 300 records match at all, so "all of them" may be fewer than 100.)
--   rhd_stretch (migration 300, kept): the km a title gives cut out of the road the title numbers;
--     its test stays the landmark calibration (bld.rhd_landmark), only its note changes.
-- Both start closed and open like every other gate, on a passing app.loc_gate_eval of themselves
-- (trigger app.loc_gate_guard, migration 300), recorded by etl/build/loc_gate_eval.sh.
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('rhd_package', 6, '{"test":"hand_read","precision":0.97,"sample":"all would-draw rows, or a seeded 100"}', 'migration 308',
   'RHD works whose package number RHD''s own map of works draws (PMP_All): the line is that drawing');

update app.loc_gate
   set note = 'RHD N/R/Z roads on RHD''s own field road layer, cut by the km chainage a title gives (plus a band)',
       changed_by = 'migration 308'
 where method = 'rhd_stretch' and not enabled;
