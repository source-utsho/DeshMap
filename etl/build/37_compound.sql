-- Step 37 (before 37_loc_agent.sql, which sorts after it): method 10, a government compound the
-- title names (docs/LOCATE.md "Method 10 — compounds"). Reads gz.compound (etl/gz/build_compound.sql:
-- one OpenStreetMap feature per compound, accepted by rule or by a reader) and app.loc_gate; writes
-- bld.m10_* (everything read and decided: the yields, the samples and the back-test come from there)
-- and, only while the gate compound is on, P1 rows (evidence site_compound) to bld.record_place.
--   which records  not an R1 kind; no pin or line yet (P3 or coarser); a site work type (not road, bridge,
--                  embankment); not a purchase - as method 3. Read: the title and the three location
--                  texts (work_location, the lot's location, location_as_printed)
--   phrases        etl.compound_hits (a DC office, judge court, jail, circuit house, police lines,
--                  district hospital, upazila health complex or parishad, medical college) and the
--                  named compounds' title_re (compound_named.tsv: the Secretariat, DMCH, ...); a kind
--                  phrase inside a named one's ("Rajarbagh Police Lines") is the named one's.
--                  Refused: next to it, named after it (a road, a mosque), being built (it may stand
--                  elsewhere), a residence, another officer's office (etl.compound_refusal)
--   district       the record's place rows (P3-P5: the upazilas and districts its text or lot names),
--                  else its buying office's district. Two districts: nothing. Dhaka (D-18): the
--                  city's two corporations, when the record names no upazila (the PWD's Dhaka
--                  divisions work in the city)
--   candidates     an accepted compound of the phrase's kind in that district whose point lies in
--                  the record's place (its upazilas plus 500 m, else the district or the city). The
--                  word before the phrase must be a name of the compound's place or a plain word
--                  ("repair of", "inside the"; etl.compound_lead_ok). An upazila's health complex or
--                  parishad: the word before is a name of that upazila, or the record names exactly
--                  that upazila. A medical college: the words before the phrase end with its name.
--                  A named compound: its own title_re, in its district
--   refused whole  a title of several sites (etl.compound_multi_site); a text naming another
--                  district (a district name that is not also the name of a place inside the
--                  record's district), or for an upazila's compound another upazila of the district;
--                  a text (with the description) naming a union none of whose namesakes lies within
--                  2 km of the compound (other_union)
--   one compound   every phrase not refused has a candidate, and all the candidates are one place
--                  (within 300 m: a named compound and the kind's compound on the same feature).
--                  Two places, or a phrase with no candidate: nothing. A work whose records give
--                  two places: nothing for any of them
--   back-test      the same reading of the records that have a typed pin (the warehouse's or
--                  method 0's), without the pin: a compound more than 500 m from the pin is a
--                  conflict (bld.m10_conflict); the gate needs 5% or fewer (migration 304)
-- Variables (for a private run): b (bld), pn (pub_next), gzs (gz).

\set ON_ERROR_STOP on
\if :{?b}
\else
\set b bld
\endif
\if :{?pn}
\else
\set pn pub_next
\endif
\if :{?gzs}
\else
\set gzs gz
\endif

drop table if exists :b.m10_work_drawn, :b.m10_rec, :b.m10_title, :b.m10_text, :b.m10_hit, :b.m10_area, :b.m10_areas, :b.m10_rh, :b.m10_cand,
  :b.m10_other, :b.m10_judged, :b.m10_conflict, :b.m10_upz_words;
delete from :b.record_place where method = 'compound';
\timing on

select to_regclass(:'gzs' || '.compound') is not null as have_cmp \gset
\if :have_cmp
\else
\echo step 37: gz.compound is not loaded (etl/gz/run.sh); method 10 is skipped
\endif

\if :have_cmp
-- the named compounds' phrases (bn_fold'ed: titles are read folded), and a cheap word filter. The
-- leading '|' lives inside the variable and it is '' when no named compound is accepted: psql's
-- \gset leaves a NULL unset (the step then fails on the literal :'named_re'), and a bare trailing
-- '|' in the pattern would be an empty alternative that matches every title.
select coalesce('|' || string_agg(etl.bn_fold(title_re), '|'), '') as named_re
  from :gzs.compound where kind = 'named' and status = 'accepted' and etl.bn_fold(title_re) <> '' \gset

set max_parallel_workers_per_gather = 4;
set parallel_setup_cost = 10;
set parallel_tuple_cost = 0.001;
create table :b.m10_rec as
select r.record_id, r.work_id, r.procurement_nature as nature, coalesce(r.title_en, r.title_bn) as title,
       concat_ws(' ; ', coalesce(r.title_en, r.title_bn), nullif(r.detail ->> 'work_location', ''),
                 nullif(r.detail -> 'lot' ->> 'location', ''), nullif(r.detail ->> 'location_as_printed', '')) as t
  from :pn.record r
 -- R1: an award, order or project of these sources is never drawn (none of them gives a site; the
 -- first build with compounds, 23 Dec 2026, pinned 62 World Bank, AIIB and BPPA awards)
 where not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
   and etl.compound_fold(concat_ws(' ; ', coalesce(r.title_en, r.title_bn), r.detail ->> 'work_location', r.detail -> 'lot' ->> 'location',
                                   r.detail ->> 'location_as_printed'))
       ~ ('(commissioner|collectorate|\md\.? ?c\.?(''?s)? |judge|jail|prison|karagar|circuit|police line|hospital|health complex|\muz?hc\M'
          || '|complex|parishad|medical college|জেলা প্রশাসক|ডিসি অফিস|কালেক্টরেট|জজ|কারাগার|জেলখানা|সার্কিট|পুলিশ লাইন|হাসপাতাল'
          || '|স্বাস্থ্য কমপ্লেক্স|উপজেলা পরিষদ|মেডিকেল কলেজ' || :'named_re' || ')');
-- A work is one place on the map: 40_work_place.sql keeps every record's rows, so a record is read
-- for a compound only when no record of its work has a pin or a line already. The back-test reads
-- the works with a typed pin (any of their records'), against the nearest of those pins.
create table :b.m10_work_drawn as
select r.work_id,
       st_collect(rp.geom) filter (where rp.precision = 1 and rp.geom is not null
                                     and (rp.method is null or rp.method = 'typed_coords')) as typed
  from :b.record_place rp join :pn.record r using (record_id)
 where rp.precision <= 2 and r.work_id is not null
 group by r.work_id;
create index on :b.m10_work_drawn (work_id);
alter table :b.m10_rec add column unplaced bool, add column typed geometry;
update :b.m10_rec m set unplaced = not exists (select 1 from :b.record_place rp where rp.record_id = m.record_id and rp.precision <= 2)
                                   and not exists (select 1 from :b.m10_work_drawn w where w.work_id = m.work_id),
       typed = (select w.typed from :b.m10_work_drawn w where w.work_id = m.work_id);
-- production reads the records whose work has no pin or line; the back-test the ones with a typed pin
delete from :b.m10_rec where not unplaced and typed is null;
create index on :b.m10_rec (record_id);

create table :b.m10_title as
select title, nature, etl.work_type(title, nature) as work_type from (select distinct title, nature from :b.m10_rec) x;
alter table :b.m10_title add column purchase bool;
update :b.m10_title set purchase = etl.is_purchase(nature, work_type, title);
delete from :b.m10_rec m using :b.m10_title t
 where t.title = m.title and t.nature is not distinct from m.nature
   and (t.purchase or t.work_type in ('road', 'bridge_culvert', 'irrigation_embankment'));

create table :b.m10_text as select distinct t from :b.m10_rec;
analyze :b.m10_text;
create table :b.m10_hit as
select x.t, h.kind, null::text as compound_id, h.phrase, h.pos, h.pre, h.post, h.lead, h.refused
  from :b.m10_text x, lateral etl.compound_hits(x.t) h;
insert into :b.m10_hit (t, kind, compound_id, phrase, pos, pre, post, lead, refused)
select x.t, 'named', c.compound_id, m.phrase, m.pos,
       substr(x.f, greatest(1, m.pos - 60), m.pos - greatest(1, m.pos - 60)), substr(x.f, m.pos + length(m.phrase), 40), '',
       etl.compound_refusal('named', substr(x.f, greatest(1, m.pos - 60), m.pos - greatest(1, m.pos - 60)), m.phrase,
                            substr(x.f, m.pos + length(m.phrase), 40))
  from (select t, etl.compound_fold(t) as f from :b.m10_text) x
  join :gzs.compound c on c.kind = 'named' and c.status = 'accepted' and x.f ~ etl.bn_fold(c.title_re)
  cross join lateral (select regexp_substr(x.f, etl.bn_fold(c.title_re)) as phrase, regexp_instr(x.f, etl.bn_fold(c.title_re)) as pos) m;
reset max_parallel_workers_per_gather;
reset parallel_setup_cost;
reset parallel_tuple_cost;
-- a kind's phrase inside a named compound's ("Kurmitola General Hospital") is the named one's
delete from :b.m10_hit k using :b.m10_hit n
 where n.kind = 'named' and k.kind <> 'named' and k.t = n.t
   and k.pos < n.pos + length(n.phrase) and n.pos < k.pos + length(k.phrase);
create index on :b.m10_hit (t);
delete from :b.m10_rec m where not exists (select 1 from :b.m10_hit h where h.t = m.t);

-- where each record is: the upazilas and districts of its rows at P3-P5 (never a pin's), else
-- its buying office's district
create table :b.m10_area as
select r.record_id,
       array_agg(distinct up.upazila_id) filter (where rp.precision between 3 and 4 and up.upazila_id is not null) as upazilas,
       array_agg(distinct up.district_id) filter (where rp.precision between 3 and 5 and up.district_id is not null) as districts,
       max(rp.office_district_id) as office_district_id
  from :b.m10_rec r
  left join :b.record_place rp on rp.record_id = r.record_id
  left join :b.place_up up on up.place_id = rp.place_id
 group by r.record_id;
alter table :b.m10_area add column district_id text, add column area_key text, add column area_tier text;
update :b.m10_area set district_id = case when cardinality(districts) = 1 then districts[1]
                                          when districts is null then office_district_id end;
update :b.m10_area set area_key = case when upazilas is not null then 'u:' || array_to_string(upazilas, ',')
                                       when district_id = 'D-18' then 'city' else district_id end,
                       area_tier = case when upazilas is not null then 'upazila' when district_id = 'D-18' then 'city' else 'district' end
 where district_id is not null;
-- each distinct area once (a geometry per record would copy a district's outline 100k times)
create table :b.m10_areas as
select k.area_key,
       case when k.area_key like 'u:%' then (select st_union(st_buffer(p.geom, 0.005)) from :pn.place p
                                              where p.place_id = any (string_to_array(substr(k.area_key, 3), ',')))
            when k.area_key = 'city' then (select st_union(p.geom) from :pn.place p where p.place_id in ('CC-dhaka_north', 'CC-dhaka_south'))
            else (select p.geom from :pn.place p where p.place_id = k.area_key) end as area
  from (select distinct area_key from :b.m10_area where area_key is not null) k;
alter table :b.m10_areas add primary key (area_key);

-- the names of each upazila (for "Sonagazi Upazila Health Complex")
create table :b.m10_upz_words as
select place_id as upazila_id, array_agg(distinct w) as words
  from (select a.place_id, w from :pn.place_alias a, unnest(regexp_split_to_array(public.dm_norm(etl.bn_fold(a.alias)), ' ')) w
         where a.tier = 'upazila'
        union
        select p.place_id, w from :pn.place p, unnest(regexp_split_to_array(public.dm_norm(p.name_en) || ' ' || public.dm_norm(etl.bn_fold(p.name_bn)), ' ')) w
         where p.tier = 'upazila') x
 where w <> '' and w <> all (etl.compound_generic_words())
 group by 1;
alter table :b.m10_upz_words add primary key (upazila_id);

-- each record's phrases, and their candidates
create table :b.m10_rh as
select r.record_id, h.kind, h.compound_id as named_id, h.phrase, h.pos, h.pre, h.post, h.lead, h.refused
  from :b.m10_rec r join :b.m10_hit h on h.t = r.t;
create index on :b.m10_rh (record_id);

create table :b.m10_cand as
select rh.record_id, rh.kind, rh.pos, c.compound_id, c.feature_id, c.pt
  from :b.m10_rh rh
  join :b.m10_area a using (record_id)
  join :b.m10_areas g using (area_key)
  join :gzs.compound c on c.status = 'accepted' and c.district_id = a.district_id and st_intersects(g.area, c.pt)
 where rh.refused is null
   and case
         when rh.kind = 'named' then c.compound_id = rh.named_id
         when rh.kind in ('uhc', 'upazila_parishad') then c.kind = rh.kind
              and (rh.lead = any (coalesce((select w.words from :b.m10_upz_words w where w.upazila_id = c.upazila_id), '{}'::text[]))
                   or (etl.compound_lead_ok(rh.lead, '{}') and a.upazilas = array[c.upazila_id]))
         when rh.kind = 'medical_college' then c.kind = rh.kind
              and (' ' || public.dm_norm(rh.pre)) like '% ' || c.core_norm
         else c.kind = rh.kind and etl.compound_lead_ok(rh.lead, c.place_words)
       end;

create index on :b.m10_cand (record_id);

-- texts that name another district (a district's name that is not also a place inside the record's
-- district), or, for an upazila's compound, another upazila of the district
create temp table m10_alias as
select distinct public.dm_norm(etl.bn_fold(pa.alias)) as w, pa.place_id, pa.tier,
       case when p.tier = 'district' then p.place_id else p.district_id end as district_id
  from :pn.place_alias pa join :pn.place p using (place_id);
delete from m10_alias where length(w) < 4 or w = any (etl.compound_generic_words());
create index on m10_alias (w);
analyze m10_alias;
-- the words and word pairs of each text, split once into a table (a lateral split is re-run for
-- every subscript), kept only where they are a district's or upazila's name
create temp table m10_ws as
select t, regexp_split_to_array(public.dm_norm(etl.bn_fold(t)), ' ') as ws from :b.m10_text;
create temp table m10_tw as
select distinct x.t, x.w
  from (select m.t, m.ws[i] as w from m10_ws m, generate_subscripts(m.ws, 1) i
        union all
        select m.t, m.ws[i] || ' ' || m.ws[i + 1] from m10_ws m, generate_subscripts(m.ws, 1) i where i < cardinality(m.ws)) x
 where exists (select 1 from m10_alias n where n.w = x.w and n.tier in ('district', 'upazila'));
create index on m10_tw (t);
analyze m10_tw;
create table :b.m10_other as
with tok as (
  select r.record_id, a.district_id, w.w
    from :b.m10_rec r join :b.m10_area a using (record_id)
    join m10_tw w on w.t = r.t
   where a.district_id is not null)
select distinct t.record_id, n.tier, n.place_id
  from tok t join m10_alias n on n.w = t.w
 where n.tier in ('district', 'upazila')
   -- the name is not also a place inside the record's district (Sherpur is a district and an upazila of Bogura)
   and case when n.tier = 'district' then n.place_id <> t.district_id
                 and not exists (select 1 from m10_alias o where o.w = n.w and o.district_id = t.district_id)
            -- an upazila of the record's district, not named like the district itself
            else n.district_id = t.district_id
                 and not exists (select 1 from m10_alias o where o.w = n.w and o.tier = 'district' and o.place_id = t.district_id) end;
create index on :b.m10_other (record_id);

-- the decisions, one per record
create table :b.m10_judged as
with r as (
  select m.record_id, m.work_id, m.unplaced, m.typed, a.district_id, a.area_tier, a.districts,
         (select count(*) from :b.m10_rh h where h.record_id = m.record_id) as n_hits,
         (select count(*) from :b.m10_rh h where h.record_id = m.record_id and h.refused is null) as n_live,
         (select string_agg(distinct h.refused, ',') from :b.m10_rh h where h.record_id = m.record_id) as refusals,
         (select count(*) from :b.m10_rh h where h.record_id = m.record_id and h.refused is null
             and not exists (select 1 from :b.m10_cand c where c.record_id = h.record_id and c.pos = h.pos and c.kind = h.kind)) as n_unresolved,
         (select count(distinct c.compound_id) from :b.m10_cand c where c.record_id = m.record_id) as n_cand,
         (select st_maxdistance(st_collect(c.pt), st_collect(c.pt)) from :b.m10_cand c where c.record_id = m.record_id) as spread,
         etl.compound_multi_site(m.t) as multi,
         exists (select 1 from :b.m10_other o where o.record_id = m.record_id and o.tier = 'district') as other_district,
         m.t
    from :b.m10_rec m join :b.m10_area a using (record_id))
select r.record_id, r.work_id, r.unplaced, r.typed, r.district_id, r.area_tier, r.n_hits, r.n_live, r.n_unresolved, r.n_cand,
       pick.compound_id, pick.kind, pick.phrase,
       case when r.district_id is null and r.districts is not null then 'two_districts'
            when r.district_id is null then 'no_district'
            when r.n_live = 0 then 'refused:' || r.refusals
            -- a house or hostel the compound owns elsewhere: the location texts repeat the owner's name
            when r.refusals ~ 'residence' then 'refused:residence'
            when r.multi then 'several_sites'
            when r.other_district then 'other_district'
            when r.n_unresolved > 0 then 'no_compound'
            when r.spread > 0.003 then 'two_compounds'
            when pick.kind in ('uhc', 'upazila_parishad')
                 and exists (select 1 from :b.m10_other o where o.record_id = r.record_id and o.tier = 'upazila'
                              and o.place_id <> pick.upazila_id) then 'other_upazila'
            else 'accepted' end as decision
  from r
  left join lateral (select c.compound_id, k.kind, h.phrase, k.upazila_id
                       from :b.m10_cand c join :b.m10_rh h on h.record_id = c.record_id and h.pos = c.pos and h.kind = c.kind
                       join :gzs.compound k on k.compound_id = c.compound_id
                      where c.record_id = r.record_id
                      order by (k.kind = 'named') desc, c.pos, c.compound_id limit 1) pick on true;

-- A text that names a union none of whose namesakes lies within about 2 km of the compound: the
-- work is at that union's clinic or school, the compound is the office or one site of several
-- ("Repair ... at Zinari Union Health & Family Welfare Center (UH&FWC) in Hossainpur Upazila Health
-- Complex"; "a Construction of tin roof of the Kurerpar Madrasa at Rasulpur Union.b ..."). The first
-- build with compounds (23 Dec 2026) drew 15 such pins 2 km or more from the union the text names,
-- and the L1 checks failed. Read: the title, the description and the three location texts. The
-- names beside "union" / "UP" ("X Union", "Char X Union", "Union: X"; not "Union: X Pourashava")
-- are compared, as the L1 check does, with the current unions of the record's district and the
-- office's: the same name, one letter off, the same consonant skeleton, or the same core without a
-- direction word. 24 records refused of 56,956 accepted. Stricter than the check on purpose: one
-- far union is enough (a text listing several unions is several sites), and a union without an
-- outline is never near.
update :b.m10_judged j set decision = 'other_union'
  from :b.m10_area a, :pn.record r, :gzs.compound c
 where a.record_id = j.record_id and r.record_id = j.record_id and c.compound_id = j.compound_id
   and j.decision = 'accepted'
   and exists (
     select 1
       from (select regexp_replace(regexp_replace(
                      concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location', r.detail -> 'lot' ->> 'location',
                                r.detail ->> 'location_as_printed'),
                      '([a-z])(Union|UNION)', '\1 \2', 'g'), '\m(Union|UNION)([A-Z])', '\1 \2', 'g') as txt) t
      cross join lateral regexp_matches(t.txt,
             '(?:([A-Za-z]+)[\s-]+)?([A-Za-z]{4,})\s+(?:union|U\.?P)\M|\munion\s*[:\-]\s*([A-Za-z]{4,})\M(?!\s*(?:pou|pau|por|mun)\w*)', 'gi') m
      cross join lateral (values (public.dm_norm(lower(coalesce(m[2], m[3])))),
                                 (case when m[1] is not null then public.dm_norm(lower(m[1] || ' ' || coalesce(m[2], m[3]))) end)) x(nm)
      where x.nm is not null and length(x.nm) >= 4
        and lower(coalesce(m[2], m[3])) !~ ('^(under|this|each|same|that|from|with|different|various|other|parishad|sadar|pourashava'
              || '|paurashava|municipality|latitude|mosque|graveyard|mondir|madrasha|eidgah|field|bazar|school|road|bari|para|pur'
              || '|nagar|ganj|char|uttar|dakshin|purba|paschim)$')
        -- a union of the record's district or the office's ...
        and exists (select 1 from :pn.place u join :pn.place_alias al on al.place_id = u.place_id
                     cross join lateral (select regexp_replace(al.alias_norm, '^(purba|pascim|paschim|utar|uttar|daksin|dakhin|north|south|east|west)\s+'
                                                               || '|\s+(purba|pascim|paschim|utar|uttar|daksin|dakhin)$', '') as core) k
                     where u.tier = 'union' and u.status = 'current' and u.district_id in (j.district_id, a.office_district_id)
                       and (al.alias_norm = x.nm or (abs(length(al.alias_norm) - length(x.nm)) <= 1 and levenshtein(al.alias_norm, x.nm) <= 1)
                            or (length(public.dm_skel(x.nm)) >= 4 and public.dm_skel(al.alias_norm) = public.dm_skel(x.nm))
                            or (k.core <> al.alias_norm and length(k.core) >= 4 and abs(length(k.core) - length(x.nm)) <= 1
                                and levenshtein(k.core, x.nm) <= 1)))
        -- ... and no union of that name within about 2 km of the compound (closer is outline noise)
        and not exists (select 1 from :pn.place u join :pn.place_alias al on al.place_id = u.place_id
                     cross join lateral (select regexp_replace(al.alias_norm, '^(purba|pascim|paschim|utar|uttar|daksin|dakhin|north|south|east|west)\s+'
                                                               || '|\s+(purba|pascim|paschim|utar|uttar|daksin|dakhin)$', '') as core) k
                     where u.tier = 'union' and u.status = 'current' and st_dwithin(u.geom, c.pt, 0.0201)
                       and (al.alias_norm = x.nm or (abs(length(al.alias_norm) - length(x.nm)) <= 1 and levenshtein(al.alias_norm, x.nm) <= 1)
                            or (length(public.dm_skel(x.nm)) >= 4 and public.dm_skel(al.alias_norm) = public.dm_skel(x.nm))
                            or (k.core <> al.alias_norm and length(k.core) >= 4 and abs(length(k.core) - length(x.nm)) <= 1
                                and levenshtein(k.core, x.nm) <= 1))));

-- a work whose records give two places is placed nowhere
update :b.m10_judged j set decision = 'work_disagrees'
  from (select j2.work_id from :b.m10_judged j2 join :gzs.compound c using (compound_id)
         where j2.decision = 'accepted' and j2.unplaced group by 1
        having st_maxdistance(st_collect(c.pt), st_collect(c.pt)) > 0.003) w
 where j.work_id = w.work_id and j.decision = 'accepted' and j.unplaced;
alter table :b.m10_judged add column pt geometry, add column feature_id text, add column licence text;
update :b.m10_judged j set pt = c.pt, feature_id = c.feature_id, licence = c.licence
  from :gzs.compound c where c.compound_id = j.compound_id and j.decision = 'accepted';
create index on :b.m10_judged (work_id);

-- the back-test: a compound more than 500 m from the record's typed pin
create table :b.m10_conflict as
select j.record_id, j.work_id, j.compound_id, round(st_distance(j.typed::geography, c.geom::geography)) as distance_m
  from :b.m10_judged j join :gzs.compound c using (compound_id)
 where j.decision = 'accepted' and j.typed is not null
   and not st_dwithin(j.typed::geography, c.geom::geography, 500);

-- the rows, while the gate is on
insert into :b.record_place (record_id, precision, place_id, geom, evidence, confidence, source,
                             differs_from_office, office_district_id, method, feature_id, licence, role, how)
select j.record_id, 1,
       -- current places only: a dissolved pourashava's or a converted union's outline still lies
       -- under the point (88 rows of the first build with compounds)
       coalesce((select p.place_id from :pn.place p where p.tier in ('union', 'pourashava') and p.status = 'current'
                    and st_intersects(p.geom, c.pt) limit 1),
                (select p.place_id from :pn.place p where p.tier in ('upazila', 'city_corporation') and p.status = 'current'
                    and st_intersects(p.geom, c.pt) limit 1),
                c.district_id),
       c.pt, 'site_compound', 'high', 'gazetteer',
       c.district_id is distinct from a.office_district_id, a.office_district_id, 'compound', c.feature_id, c.licence, 'site',
       jsonb_strip_nulls(jsonb_build_object(
         'method', 'compound', 'phrase', j.phrase,
         'compound', jsonb_strip_nulls(jsonb_build_object('id', c.compound_id, 'kind', c.kind, 'name_en', c.name_en, 'name_bn', c.name_bn,
                                                          'feature_id', c.feature_id, 'source', c.source_id,
                                                          'outline', geometrytype(c.geom) in ('POLYGON', 'MULTIPOLYGON'))),
         'area', jsonb_build_object('place_id', coalesce(a.upazilas[1], a.district_id), 'tier', a.area_tier, 'district_id', a.district_id)))
  from :b.m10_judged j
  join :gzs.compound c using (compound_id)
  join :b.m10_area a using (record_id)
 where j.decision = 'accepted' and j.unplaced
   and coalesce((select enabled from app.loc_gate where method = 'compound'), false);
analyze :b.record_place;

\echo step 37 method 10, compounds (rows added only while the gate is on)
select decision, count(*) filter (where unplaced) as unplaced, count(*) filter (where typed is not null) as typed_backtest
  from :b.m10_judged group by 1 order by 2 desc;
select (select count(*) from :b.m10_judged where decision = 'accepted' and typed is not null) as backtest_matched,
       (select count(*) from :b.m10_conflict) as backtest_conflicts,
       (select count(*) from :b.record_place where method = 'compound') as rows_added;
\endif
