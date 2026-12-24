-- gz runner, step 1b: the rules build_feature.sql reads the NSDI points with (card K2). They live in
-- gz_next, which load.sql has just made, and move to gz with it: not in schema etl, whose fingerprint
-- (etl.rules_md5) holds the hourly update until the nightly build has run with the same rules.
-- test_kind_rules.sql tries each one before anything is built.
\set ON_ERROR_STOP on

-- The kind of a Survey of Bangladesh NSDI named point
-- (W7, warehouse nsdi_point) from its f_type, refined by its name the way OpenStreetMap's are.
-- Only the kinds a works title names are mapped (card K2); every other f_type (mobile towers,
-- banks, petrol pumps, NGO schools, "Government Office" - too vague a name to tell what it is,
-- owner 24 Dec 2026 …) is null: not loaded. Cyclone shelters are (card K2b): gz_next.shelter_kind.
-- The layer's own typos ("Pri mary School", "Madrasaha", "Upazilla Office") are folded by the
-- patterns. A row that is election-related is null too (CLAUDE.md: nothing election-related).

-- Whether an NSDI row is election-related (CLAUDE.md: never exported or shown): election / electoral,
-- nirbachon / nirvachan, নির্বাচন, ইলেকশন, voter / ভোটার, polling centre / ভোটকেন্দ্র, and the layer's
-- own "Elction". Never a bare "elect": electricity offices and substations stay. export.sh filters
-- the warehouse copy with the same pattern and check.sql uses this function: keep them equal.
create or replace function gz_next.nsdi_election(f_type text, f_name text) returns boolean
language sql immutable parallel safe as $$
  select concat_ws(' ', f_type, f_name) ~* '(electi?on|electoral|elction|nirbac|nirbach|nirvach|নির্বাচ|ইলেকশন|ভোটার|ভোট\s*কেন্দ্র|polling\s*(centre|center|station)|\mvoters?\M)' $$;

-- The kind of a disaster shelter (NSDI's "Cyclone Shelter" / "Cyclone Center" rows, OpenStreetMap's
-- amenity=shelter) from its name (card K2b). Many shelters are schools: a school-cum-cyclone-shelter
-- ("Char Uttar Bhutardia Govt. Primary School Cyclone Centre", "Rayertabok H/S (Cyclone Shelter)") is
-- the school, of the school's kind and group, so it stands with the school's other points and a
-- works title that names the school (etl.site_phrase reads "Rampur High School Flood Shelter" as the
-- school) and is never counted twice. Housing (Ashrayan / Abasan projects: prokolpo, আশ্রয়ণ) and bus or
-- passenger shelters (যাত্রী ছাউনি) are none, even at a school. Otherwise a name with a disaster
-- word (cyclone and its spellings, flood, disaster, multipurpose, ঘূর্ণিঝড়, আশ্রয়কেন্দ্র …) is a cyclone
-- shelter (a flood or multipurpose disaster shelter too: one kind of building). A plain "shelter",
-- "kendro" or "আশ্রয়" is enough only when the row is already typed a cyclone shelter (typed: NSDI's
-- f_type); on OpenStreetMap's amenity=shelter it is anything from a park shelter to a "Core shelter"
-- in a camp. Any other name ("Watch Tower", "Mujib Killa", a clinic's or a health centre's name) is
-- no shelter we can tell, null. A bare "Cyclone Shelter" is a shelter whose core is empty
-- (etl.inst_core): it never matches.
create or replace function gz_next.shelter_kind(name text, typed boolean default false) returns text
language sql immutable parallel safe as $$
  select case
    when name is null then null
    when name ~* '(\mbus\M|passenger|\mjatri|waiting|\mstand\M|counter|abas[ao]n|abashan|prokolpo|prokalpa|prokalpo|যাত্রী|ছাউনি|ছাউনী|আশ্রয়ণ|আবাসন|প্রকল্প)' then null
    when name ~* 'school\s*(and|&)\s*college|স্কুল\s*(ও|এন্ড)\s*কলেজ' then 'school_college'
    when name ~* 'madras|madrsa|মাদ্রাসা|মাদরাসা' then 'madrasa'
    when name ~* 'primary|\mg\.?\s?p\.?\s?s\M|\mrngps\M|\mpry\M|প্রাথমিক' then 'school_primary'
    when name ~* 'high\s+school|secondary|\mh\s*/\s*s\M|উচ্চ\s+বিদ্যাল|মাধ্যমিক' then 'school_secondary'
    when name ~* 'college|কলেজ' then 'college'
    when name ~* 'school|বিদ্যাল' then 'school'
    when name ~* '(cyc?lon|cycole|cyeclon|syclon|chayclon|chyclon|\mflood|disaster|multi[\s-]*purpose|b?h?ahumukhi|ghurni|a?sh?r[ao]y[ao]n\s*kendr|সাইক্লোন|ঘূর্ণি|বন্যা|দুর্যোগ|বহুমুখী|আশ্র\S*\s*কেন্দ্র)' then 'cyclone_shelter'
    when typed and name ~* '(shel+ter|sel+ter|shal+ter|kendr[oa]|শেল্টার|সেল্টার|আশ্র)' then 'cyclone_shelter'
  end $$;

create or replace function gz_next.nsdi_kind(f_type text, f_name text) returns text
language sql immutable parallel safe as $$
  select case
    when gz_next.nsdi_election(f_type, f_name) then null
    when f_type ~* '^\s*pri\s*mary\s+school' then 'school_primary'
    when f_type ~* '^\s*high\s+school' then
      case when f_name ~* 'school\s*(and|&)\s*college' then 'school_college'
           when f_name ~* 'madras' then 'madrasa'
           else 'school_secondary' end
    when f_type ~* '^\s*madras' then 'madrasa'
    when f_type ~* '^\s*college\s*/\s*institute' then
      case when f_name ~* 'school\s*(and|&)\s*college' then 'school_college'
           when f_name ~* 'medical\s+college' then 'medical_college'
           when f_name ~* 'college' then 'college'
           end   -- (polytechnics and training institutes: no kind a title names)
    when f_type ~* '^\s*community\s+clinic' then 'community_clinic'
    when f_type ~* '^\s*government\s+hospital' then
      case when f_name ~* '\munion\M|\mu\.?\s?p\M|family|welfare|kollan|kalyan|kallyan' then 'fwc'
           when f_name ~* 'health\s+complex|\muhc\M|uzhc|\mupa?[zj]+i?l+a\M|upozila' then 'uhc'
           else 'hospital' end
    when f_type ~* '^\s*market' then case when f_name ~* 'growth\s+cent' then 'growth_centre' else 'market' end
    when f_type ~* '^\s*union\s+p[ao]r?[io]sh' then 'up_office'
    when f_type ~* '^\s*upa?z+i?l+a\s+office' then
      case when f_name ~* '(upa?[zj]+i?l+a|upozila)\s+(parishad|parisad|porishod|complex)|উপজেলা\s+পরিষদ' then 'upazila_complex'
           else 'govt_office' end
    when f_type ~* '^\s*post\s+office' then 'post_office'
    when f_type ~* '^\s*police\s+station' then 'police_station'
    when f_type ~* '^\s*fire\s+service' then 'fire_station'
    when f_type ~* '^\s*cyc?lone?\s+(shel+ter|cent)' then gz_next.shelter_kind(f_name, true)
  end $$;

-- The kind group of a gazetteer kind, for the sources whose kind is read from a name or a type
-- (NSDI; DeshMap's own pins use the same groups).
create or replace function gz_next.kind_group_of(kind text) returns text
language sql immutable parallel safe as $$
  select case
    when kind is null then null
    when kind ~ 'school|college|madrasa' then 'education'
    when kind in ('mosque', 'eidgah', 'graveyard', 'temple', 'church', 'pagoda', 'place_of_worship') then 'religious'
    when kind in ('market', 'growth_centre') then 'market'
    when kind in ('uhc', 'community_clinic', 'fwc', 'hospital', 'clinic') then 'health'
    when kind = 'ghat' then 'crossing'
    when kind in ('police_station', 'fire_station', 'cyclone_shelter') then 'other'
    else 'council' end $$;

-- The kind of a DGHS facility from the registry's facility_type (dghs_facility_registry; the name
-- list `dghs` and the coordinates `dghs_loc`, card K2d, both read it). Offices, municipalities,
-- training schools and the like are health_other: no kind a works title names, never a candidate.
create or replace function gz_next.dghs_kind(facility_type text) returns text
language sql immutable parallel safe as $$
  select case
    when facility_type ~* 'community clinic' then 'community_clinic'
    when facility_type ~* 'upazila health complex' then 'uhc'
    when facility_type ~* 'family welfare|uh&fwc|union health' then 'fwc'
    when facility_type ~* 'hospital|medical college hospital' then 'hospital'
    when facility_type ~* 'medical college' then 'medical_college'
    else 'health_other' end $$;

-- The decimals of a coordinate pair as typed ("24.22571,90.6435" -> 4): the fewer of the two, null
-- when either part has no decimal point. Two decimals are a grid of about 1 km.
create or replace function gz_next.coord_decimals(coord_text text) returns int
language sql immutable parallel safe as $$
  select case when coord_text ~ '^\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*$' then
    least(length(substring(split_part(coord_text, ',', 1) from '\.(\d+)')), length(substring(split_part(coord_text, ',', 2) from '\.(\d+)')))
  end $$;

-- Whether a DGHS facility point can stand for the facility (card K2d), first that applies:
-- coarse_point (typed with fewer than three decimals or unreadably: never a site), duplicate_point
-- (the same point given to another facility of a different name: an office's default), on_place_centre
-- (within 30 m of the centroid of the union, upazila or district outline it lies in: a place typed as
-- a site, as the pin rule "point_on_place_centre"), else null (a site).
create or replace function gz_next.dghs_point_flag(decimals int, others_on_point int, centroid_m float8) returns text
language sql immutable parallel safe as $$
  select case
    when coalesce(decimals, 0) < 3 then 'coarse_point'
    when coalesce(others_on_point, 0) > 0 then 'duplicate_point'
    when centroid_m <= 30 then 'on_place_centre'
  end $$;
