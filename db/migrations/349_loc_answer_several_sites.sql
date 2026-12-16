-- Location engine, agent sessions (docs/LOCATE.md, method 7; instruction sheet dm-loc-2): the pick
-- `multi_site` ("the work is at several institutions") gets a reason of its own, `several_sites`.
-- Under dm-loc-1 no listed reason fitted it. Range 300-349 (L4 took 349, the top of the range).
-- No answer was ever stored under dm-loc-1, so nothing has to be rewritten.

alter table app.loc_answer drop constraint loc_answer_reason_check;
alter table app.loc_answer add constraint loc_answer_reason_check check (reason in (
  -- site
  'name_and_type_match', 'only_candidate_in_union', 'village_matches', 'two_sources_agree',
  'type_mismatch', 'road_landmark_not_site', 'names_differ', 'several_alike', 'several_sites',
  -- stretch
  'meets_higher_class_road', 'end_name_matches', 'ends_unclear'));
