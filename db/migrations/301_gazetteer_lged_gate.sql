-- Method 3 (docs/LOCATE.md): a pin whose coordinate comes from the HDX "Education facilities by LGED"
-- layer is shown only while this gate is on. The layer's licence is unclear (HDX lists it as
-- "Other" under the legacy HR.info terms, whose page could not be read; LGED states none), so the
-- survey may be loaded, matched, measured and used to corroborate another source, but its points
-- are not published until the owner rules (docs/LOCATE.md "Open owner decisions" 7). The gate
-- opens like every other one: only on a passing app.loc_gate_eval of itself - here a row with
-- test_set 'owner_decision' recording the owner's ruling (trigger app.loc_gate_guard, migration 300).
insert into app.loc_gate (method, method_no, threshold, changed_by, note) values
  ('gazetteer_lged_coords', 3, '{"test":"owner_decision","why":"HDX LGED education layer licence unclear"}',
   'migration 301', 'coordinates from the LGED 2005 school survey (HDX): shown only after the owner rules on its licence');
