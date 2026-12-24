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
  ('nsdi_election: Upazila Election Office', gz_next.nsdi_election('Upazila Office', 'Upazila Election Office')::text, 'true'),
  ('nsdi_election: Electoral ...', gz_next.nsdi_election('Government Office', 'Electoral Training Institute')::text, 'true'),
  ('nsdi_election: ভোটকেন্দ্র', gz_next.nsdi_election('High School', 'রামপুর ভোটকেন্দ্র')::text, 'true'),
  ('nsdi_election: ভোট কেন্দ্র (with a space)', gz_next.nsdi_election(null, 'রামপুর ভোট কেন্দ্র')::text, 'true'),
  ('nsdi_election: Polling Centre', gz_next.nsdi_election('Primary School', 'Rampur Polling Centre')::text, 'true'),
  ('nsdi_election: ইলেকশন অফিস', gz_next.nsdi_election(null, 'উপজেলা ইলেকশন অফিস')::text, 'true'),
  ('nsdi_election: a voter centre', gz_next.nsdi_election(null, 'Voter Registration Centre')::text, 'true'),
  ('nsdi_election: an election type', gz_next.nsdi_election('Election Office', 'Upazila Office')::text, 'true'),
  ('nsdi_election: Palli Bidyut / Electricity Office is kept', gz_next.nsdi_election('Upazila Office', 'Palli Bidyut / Electricity Office')::text, 'false'),
  ('nsdi_election: an electrical substation is kept', gz_next.nsdi_election('Government Office', 'Electrical substation')::text, 'false'),
  ('nsdi_election: a primary school is kept', gz_next.nsdi_election('Primary School', 'Govt. Primary School')::text, 'false'),
  ('nsdi_kind: a Polling Centre school row is never loaded', coalesce(gz_next.nsdi_kind('Primary School', 'Rampur Polling Centre'), 'null'), 'null'),
  ('nsdi_kind: an electricity office is still an upazila office', gz_next.nsdi_kind('Upazila Office', 'Palli Bidyut Electricity Office'), 'govt_office'),
  ('nsdi_kind: a mobile tower is not loaded', coalesce(gz_next.nsdi_kind('Mobile Tower', 'GP Tower'), 'null'), 'null'),
  ('nsdi_kind: a cyclone shelter', gz_next.nsdi_kind('Cyclone Shelter', 'Rampur Cyclone Shelter'), 'cyclone_shelter'),
  ('nsdi_kind: the layer''s "Cyclone Center" and "Cyclon Shelter"', gz_next.nsdi_kind('Cyclone Center', 'Kalikabari Cyclone Shelter') || ' ' || gz_next.nsdi_kind('Cyclon Shelter', 'Cyclone Shelter'), 'cyclone_shelter cyclone_shelter'),
  ('nsdi_kind: a bare "Cyclone Shelter" is a shelter (its core is empty: it never matches)', gz_next.nsdi_kind('Cyclone Shelter', 'Cyclone Shelter'), 'cyclone_shelter'),
  ('nsdi_kind: a shelter that is a primary school is the school', gz_next.nsdi_kind('Cyclone Shelter', 'Char Uttar Bhutardia Govt. Primary School Cyclone Centre'), 'school_primary'),
  ('nsdi_kind: GPS cum cyclone shelter is the school', gz_next.nsdi_kind('Cyclone Shelter', 'South Kurskul GPS cum Cyclone Shelter'), 'school_primary'),
  ('nsdi_kind: H/S (Cyclone Shelter) is the high school', gz_next.nsdi_kind('Cyclone Shelter', 'Rayertabok H/S (Cyclone Shelter)'), 'school_secondary'),
  ('nsdi_kind: a madrasa flood shelter is the madrasa', gz_next.nsdi_kind('Cyclone Shelter', 'Ghilatola Samadia Fazil Madrasha Flood Shelter'), 'madrasa'),
  ('nsdi_kind: a shelter typo is still a shelter', gz_next.nsdi_kind('Cyclone Shelter', 'Paschim Kanudaskati Cyeclone Shelter'), 'cyclone_shelter'),
  ('nsdi_kind: Asrayan Kendro is a shelter', gz_next.nsdi_kind('Cyclone Shelter', 'Char Kashem Asrayan Kendro'), 'cyclone_shelter'),
  ('nsdi_kind: ঘূর্ণিঝড় আশ্রয়কেন্দ্র is a shelter', gz_next.nsdi_kind('Cyclone Shelter', 'রামপুর ঘূর্ণিঝড় আশ্রয়কেন্দ্র'), 'cyclone_shelter'),
  ('nsdi_kind: a shelter row named "Watch Tower" is not loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Watch Tower'), 'null'), 'null'),
  ('nsdi_kind: a shelter row with a clinic''s name is not loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Chandraprashad Community Clinic'), 'null'), 'null'),
  ('nsdi_kind: a shelter used as a polling centre is never loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Rampur Cyclone Shelter Vote Kendro Polling Centre'), 'null'), 'null'),
  ('nsdi_kind: a Government Office is still not loaded (owner 24 Dec: too vague)', coalesce(gz_next.nsdi_kind('Government Office', 'Rampur Office'), 'null'), 'null'),
  ('shelter_kind: an OpenStreetMap bus shelter is no shelter we can tell', coalesce(gz_next.shelter_kind('মতিঝিল যাত্রী ছাউনি'), 'null'), 'null'),
  ('shelter_kind: OSM "Rampur Bus Shelter" is no cyclone shelter', coalesce(gz_next.shelter_kind('Rampur Bus Shelter'), 'null'), 'null'),
  ('shelter_kind: OSM "Passenger Shelter" is no cyclone shelter', coalesce(gz_next.shelter_kind('Passenger Shelter'), 'null'), 'null'),
  ('shelter_kind: OSM "Bus Stand Shelter" is no cyclone shelter', coalesce(gz_next.shelter_kind('Bus Stand Shelter'), 'null'), 'null'),
  ('shelter_kind: OSM "Rampur Health Centre" is no cyclone shelter', coalesce(gz_next.shelter_kind('Rampur Health Centre'), 'null'), 'null'),
  ('shelter_kind: OSM আশ্রয়ণ প্রকল্প (housing) is no cyclone shelter', coalesce(gz_next.shelter_kind('কৃষ্ণপুর আশ্রয়ণ প্রকল্প'), 'null'), 'null'),
  ('shelter_kind: OSM "Mujib Killa" (a raised mound) is no cyclone shelter', coalesce(gz_next.shelter_kind('Mujib Killa'), 'null'), 'null'),
  ('shelter_kind: OSM "Core shelter" / "Park Shelter" / a bare "Shelter" need a disaster word', coalesce(gz_next.shelter_kind('Core shelter'), 'null') || ' ' || coalesce(gz_next.shelter_kind('Park Shelter'), 'null') || ' ' || coalesce(gz_next.shelter_kind('Shelter'), 'null'), 'null null null'),
  ('shelter_kind: OSM "Abasan Kendra" (housing) is no shelter', coalesce(gz_next.shelter_kind('Maddha Char Ganga Abasan Kendra'), 'null'), 'null'),
  ('shelter_kind: OSM "Somurtajahan College Jatri Chauni" is a passenger shelter, not the college', coalesce(gz_next.shelter_kind('Somurtajahan College Jatri Chauni'), 'null'), 'null'),
  ('shelter_kind: OSM disaster and misspelt cyclone shelters are shelters', gz_next.shelter_kind('Disaster Shelter') || ' ' || gz_next.shelter_kind('Choto Doli cyclon shelter') || ' ' || gz_next.shelter_kind('Rampur Masjid Kum Cycole Center') || ' ' || gz_next.shelter_kind('Samudaft Ghurni Jhor Shelter center'), 'cyclone_shelter cyclone_shelter cyclone_shelter cyclone_shelter'),
  ('shelter_kind: a typed row may be a plain "shelter" or "kendro", an untyped one may not', gz_next.shelter_kind('Rampur Shelter', true) || ' ' || coalesce(gz_next.shelter_kind('Rampur Shelter'), 'null'), 'cyclone_shelter null'),
  ('nsdi_kind: a cyclone-shelter row named a bus shelter or passenger shelter is not loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Rampur Bus Shelter'), 'null') || ' ' || coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Passenger Shelter'), 'null'), 'null null'),
  ('nsdi_kind: a cyclone-shelter row named a health centre or আশ্রয়ণ প্রকল্প is not loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Rampur Health Centre'), 'null') || ' ' || coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'কৃষ্ণপুর আশ্রয়ণ প্রকল্প'), 'null'), 'null null'),
  ('nsdi_kind: a cyclone-shelter row named "Mujib Killa" is not loaded', coalesce(gz_next.nsdi_kind('Cyclone Shelter', 'Mujib Killa'), 'null'), 'null'),
  ('shelter_kind: an unnamed shelter is none', coalesce(gz_next.shelter_kind(null), 'null'), 'null'),
  ('shelter_kind: OpenStreetMap''s "GPS Kam Cyclone Center"', gz_next.shelter_kind('44 No Mukhar Banda GPS Kam Cyclone Center'), 'school_primary'),
  ('kind_group_of: a cyclone shelter is other', gz_next.kind_group_of('cyclone_shelter'), 'other'),
  ('kind_group_of: a madrasa is education', gz_next.kind_group_of('madrasa'), 'education'),
  ('kind_group_of: a family welfare centre is health', gz_next.kind_group_of('fwc'), 'health'),
  ('kind_group_of: a union parishad is council', gz_next.kind_group_of('up_office'), 'council'),
  ('kind_group_of: a police station is other', gz_next.kind_group_of('police_station'), 'other');

-- DGHS facility kinds (card K2d: the name list dghs and the coordinates dghs_loc share them)
insert into kind_case values
  ('dghs_kind: a community clinic', gz_next.dghs_kind('Community Clinic'), 'community_clinic'),
  ('dghs_kind: an upazila health complex', gz_next.dghs_kind('Upazila Health Complex'), 'uhc'),
  ('dghs_kind: a union health centre is a family welfare centre', gz_next.dghs_kind('Union Health Center'), 'fwc'),
  ('dghs_kind: UH&FWC', gz_next.dghs_kind('Union Health & Family Welfare Center (UH&FWC)'), 'fwc'),
  ('dghs_kind: a district hospital', gz_next.dghs_kind('District/General Hospital'), 'hospital'),
  ('dghs_kind: a medical college hospital is a hospital', gz_next.dghs_kind('Medical College Hospital'), 'hospital'),
  ('dghs_kind: a medical college', gz_next.dghs_kind('Medical College'), 'medical_college'),
  ('dghs_kind: an upazila office is no site kind', gz_next.dghs_kind('Upazila Level Office'), 'health_other'),
  ('dghs_kind: no type', gz_next.dghs_kind(null), 'health_other'),
  ('coord_decimals: the fewer of the two', gz_next.coord_decimals('24.22571,90.6435')::text, '4'),
  ('coord_decimals: spaces around the comma', gz_next.coord_decimals(' 22.883406 , 90.860795 ')::text, '6'),
  ('coord_decimals: two decimals', gz_next.coord_decimals('22.36,91.78')::text, '2'),
  ('coord_decimals: an integer part has none', coalesce(gz_next.coord_decimals('24,90.6435')::text, 'null'), 'null'),
  ('coord_decimals: not a pair', coalesce(gz_next.coord_decimals('N/A')::text, 'null'), 'null'),
  ('dghs_point_flag: a site', coalesce(gz_next.dghs_point_flag(5, 0, 2500), 'null'), 'null'),
  ('dghs_point_flag: three decimals is still a site', coalesce(gz_next.dghs_point_flag(3, 0, 800), 'null'), 'null'),
  ('dghs_point_flag: two decimals is coarse', gz_next.dghs_point_flag(2, 0, 2500), 'coarse_point'),
  ('dghs_point_flag: no decimals read is coarse', gz_next.dghs_point_flag(null, 0, 2500), 'coarse_point'),
  ('dghs_point_flag: another facility of another name on the point', gz_next.dghs_point_flag(5, 2, 2500), 'duplicate_point'),
  ('dghs_point_flag: on an upazila centroid', gz_next.dghs_point_flag(6, 0, 12), 'on_place_centre'),
  ('dghs_point_flag: 30 m from a centroid still is', gz_next.dghs_point_flag(6, 0, 30), 'on_place_centre'),
  ('dghs_point_flag: 31 m from a centroid is not', coalesce(gz_next.dghs_point_flag(6, 0, 31), 'null'), 'null'),
  ('dghs_point_flag: no outline (no centroid) is a site', coalesce(gz_next.dghs_point_flag(6, 0, null), 'null'), 'null'),
  ('dghs_point_flag: coarse before shared', gz_next.dghs_point_flag(2, 3, 5), 'coarse_point');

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
