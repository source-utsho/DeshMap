-- rhd_stretch's bar (migration 300) names its parts audit_200 (0.95 of a hand read of 200 rows) and
-- median_err_m_max (1000 m, the landmark calibration), but etl/build/loc_gate_eval.sh judges a
-- measurement only by threshold.precision, so a passing read of 200 could never open the gate.
-- The 200 read's bar is restated as precision (same level, 0.95) with n_min 200; the median is not
-- judged by that script and goes in the measurement's detail (median_err_m), checked by whoever
-- records it against median_err_m_max. Nothing is opened here: the gate stays closed until a
-- measurement passes.
update app.loc_gate
   set threshold = threshold || '{"precision":0.95,"n_min":200}'::jsonb,
       changed_by = 'migration 309'
 where method = 'rhd_stretch' and not enabled;
