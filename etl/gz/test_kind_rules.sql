-- gz runner: tests for kind_rules.sql (run.sh runs them before build_feature.sql; a failing case
-- stops the run with the case printed, and gz stays as it was).
\set ON_ERROR_STOP on
create temp table kind_case (name text, got text, expected text);
insert into kind_case values
  ('nsdi_kind: a primary school', gz_next.nsdi_kind('Primary School', 'Joyra Govt. Primary School'), 'school_primary'),
  ('nsdi_kind: the layer''s typo "Pri mary School"', gz_next.nsdi_kind('Pri mary School', 'Rampur GPS'), 'school_primary'),
  ('nsdi_kind: a high school', gz_next.nsdi_kind('High School', 'Katigram High School'), 'school_secondary'),
  ('nsdi_kind: a high school layer row that is a school and college', gz_next.nsdi_kind('High  School', 'Rampur School & College'), 'school_college'),
  ('nsdi_kind: Madrasaha is a madrasa', gz_next.nsdi_kind('Madrasaha', 'Dergram Talimul Islam Madrasha'), 'madrasa'),
  ('nsdi_kind: a college', gz_next.nsdi_kind('College / Institute', 'Baliati College'), 'college'),
  ('nsdi_kind: a polytechnic is no kind a title names', coalesce(gz_next.nsdi_kind('College/Institute', 'National Polytechnic Institute'), 'null'), 'null'),
  ('nsdi_kind: a community clinic', gz_next.nsdi_kind('Community Clinicl', 'Putkhali Community Clinic'), 'community_clinic'),
  ('nsdi_kind: a union health centre is a family welfare centre', gz_next.nsdi_kind('Government Hospital', 'Gedura Union Health Centre'), 'fwc'),
  ('nsdi_kind: a union health complex is still the union''s', gz_next.nsdi_kind('Government Hospital', 'Nekmarad Union Health Complex'), 'fwc'),
  ('nsdi_kind: an upazila health complex', gz_next.nsdi_kind('Government Hospital', 'Upazilla Health Complex'), 'uhc'),
  ('nsdi_kind: a hospital', gz_next.nsdi_kind('Government Hospital', 'Debhata Government Hospital'), 'hospital'),
  ('nsdi_kind: a growth centre', gz_next.nsdi_kind('Market', 'Kalai Growth Centre'), 'growth_centre'),
  ('nsdi_kind: a market', gz_next.nsdi_kind('Market', 'Kachuar Bazar (Daily)'), 'market'),
  ('nsdi_kind: a union parishad', gz_next.nsdi_kind('Union Porishod', 'Fakirpara Union Parishad'), 'up_office'),
  ('nsdi_kind: an upazila parishad', gz_next.nsdi_kind('Upazilla Office', 'Hatibandha Upazila Parisad Chairman Office'), 'upazila_complex'),
  ('nsdi_kind: another upazila office', gz_next.nsdi_kind('Upazila Office', 'Upazila Land Office, Patgram'), 'govt_office'),
  ('nsdi_kind: an election office is never loaded', coalesce(gz_next.nsdi_kind('Upazila Office', 'Upazila Election Office'), 'null'), 'null'),
  ('nsdi_kind: nor a Nirbachon Bhaban', coalesce(gz_next.nsdi_kind('Government Office', 'Nirbachon Bhaban'), 'null'), 'null'),
  ('nsdi_kind: nor নির্বাচন', coalesce(gz_next.nsdi_kind('Union Parishad', 'উপজেলা নির্বাচন অফিস'), 'null'), 'null'),
  ('nsdi_kind: a mobile tower is not loaded', coalesce(gz_next.nsdi_kind('Mobile Tower', 'GP Tower'), 'null'), 'null'),
  ('nsdi_kind: a cyclone shelter is not loaded (yet)', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Rampur Cyclone Shelter'), 'null'), 'null'),
  ('kind_group_of: a madrasa is education', gz_next.kind_group_of('madrasa'), 'education'),
  ('kind_group_of: a family welfare centre is health', gz_next.kind_group_of('fwc'), 'health'),
  ('kind_group_of: a union parishad is council', gz_next.kind_group_of('up_office'), 'council'),
  ('kind_group_of: a police station is other', gz_next.kind_group_of('police_station'), 'other');

do $$
declare r record; bad int := 0;
begin
  for r in select * from kind_case loop
    if r.got is distinct from r.expected then
      raise warning 'gz kind rule case failed: % (got %, expected %)', r.name, r.got, r.expected;
      bad := bad + 1;
    end if;
  end loop;
  if bad > 0 then raise exception 'gz kind rules: % case(s) failed', bad; end if;
end $$;
select count(*) as gz_kind_rule_cases_passed from kind_case;
