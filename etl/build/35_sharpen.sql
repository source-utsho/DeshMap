-- Step 35: sharpening (docs/DATA.md §5). The place of work typed by the office on the award page
-- (egp_award_page_extra.work_location -> contracts) and the tender lot's location text
-- (egp_tender_lot.location -> tenders) are matched against pub.place_alias, by rules only:
--
--  1. Texts that read as an office address (office, bhaban, directorate, store, workshop, HQ, …)
--     or as "anywhere" (project area, as per schedule, different upazilas, …) are not read.
--  2. The text is cut into words; every run of 1-3 words is normalised with public.dm_norm and
--     looked up in place_alias (not acronyms, not aliases under 4 letters, not the generic words
--     in bld.sharp_stop). A run inside a longer matching run is dropped.
--  3. A run that names a district (or division) is a district mention, never an upazila or union
--     of the same spelling ("Khulna" is Khulna district, not Khulna Sadar).
--  4. Other runs count only inside the search area (and only when the text names at most one
--     district: a text naming several describes a corridor or a list): the office's district, the districts the
--     warehouse already found for the record, and districts the text itself names. There the run
--     must name one place - or one place and places inside it (an upazila and its pourashava of
--     the same name: the upazila is taken). Two unrelated places of that spelling: no match.
--  5. A run that is also part of the buying office's name is the office's own address: dropped.
--  6. "Sadar" next to a district mention (or alone, in the office's district) is that district's
--     Sadar upazila when the district has exactly one.
--  7. A place inside another matched place replaces it; more than three places: the text is a
--     list and is not used.
--  8. A sharpened place is kept only if it is finer than what the record already has and lies
--     inside it (inside the warehouse's upazila or district when the record has one); a text
--     naming two or three places is used only when all of them are kept (a multi-site work is
--     not shown as one of its unions).
--  9. "Rooppur" in a record that names the nuclear power plant is the plant's place, Ishwardi
--     upazila, not Ruppur union of Bera (etl.names_rooppur_plant).

drop table if exists bld.sharp_text, bld.sharp_pick, bld.sharp_new, bld.title_upazila, bld.sharp_title_first;
delete from bld.record_place where source in ('award_text', 'lot_text', 'title_text');
\timing on

-- The matcher (rules 1-7 above) is etl.read_place, a set function over a table of texts: it reads
-- bld.rp_in (id, txt, office_district, districts, office_name, p4_places, as_address) and writes
-- bld.rp_out (id, pos, run, place_id, tier). The same rules read an office's address in
-- 60_firm_office.sql (docs/LOCATE.md, method 2), with as_address = true: an address is not skipped
-- for naming an office, a street ("Station Road") does not make it a road's name, and the office's
-- own name is not taken out of it. It is set-based because sharpening reads about a million texts.
create or replace function etl.read_place() returns void language plpgsql as $f$
begin
  drop table if exists bld.sharp_stop, bld.rp_dtext, bld.rp_run, bld.rp_alias, bld.rp_hit, bld.rp_out;

  -- (sundarban: the forest, almost never Sundarban union in Mongla)
  create table bld.sharp_stop (word text primary key);
  insert into bld.sharp_stop
  select public.dm_norm(w) from unnest(string_to_array(
    'sadar,upazila,upazilla,upozila,district,dist,zilla,zila,union,pourashava,paurashava,pourasava,municipality,'
    'city,corporation,bazar,bazaar,road,para,nagar,ghat,uttar,dakshin,purba,paschim,north,south,east,west,middle,'
    'madhya,new,old,project,area,areas,office,ward,village,mouza,station,college,school,hospital,market,river,'
    'char,hat,haat,bandar,port,beel,bil,khal,canal,dam,sluice,bridge,camp,cantonment,college,lake,park,'
    'chowrasta,mor,more,bari,bhaban,house,field,land,site,dhaka division,central,main,sub,upper,lower,'
    'thana,police,fire,model,sector,block,phase,zone,circle,division,region,head,quarter,green,golden,'
    'all,any,different,various,whole,country,bangladesh,national,local,govt,government,eastern,western,'
    'northern,southern,greater,mohila,women,shishu,tower,complex,ganj,pur,deep,shallow,tube,well,ring,'
    'sundarban,sundarbans,sundorban', ','
  )) w
  on conflict do nothing;

  -- the distinct texts (rule 1: skip; a road named after its ends gives a district at most)
  create table bld.rp_dtext as
  select row_number() over () as tid, txt, as_address,
         not as_address and txt ~* '\m(office|offices|bhaban|bhabon|bhavan|directorate|headquarters?|hq|h/q|secretariat|workshop|stores?|warehouse|depot|godown|sub-?division|circle|laboratory|lab|pe|campus|dghs|cmsd|central medical|division|region|range|zone|districts|including|route|delivery schedule|as per|mentioned|project area|any place|anywhere|different|various|several|all over|whole country|throughout)\M' as skip,
         -- (national highways are N1-N8: "Sonamosjid Baliadighi N 6")
         not as_address and txt ~* '\m(road|rd|highway|kmp?|km|chainage|to)\M|\m[nrz]\s?-?\s?\d{1,4}\M' as road_text
    from (select distinct txt, as_address from bld.rp_in) d;
  create index on bld.rp_dtext (txt, as_address);

  -- runs of 1-3 words (rule 2)
  create table bld.rp_run as
  with w as (
    select tid, regexp_split_to_array(btrim(regexp_replace(txt, '[^a-zA-Z0-9ঀ-৿]+', ' ', 'g')), ' ') as words
      from bld.rp_dtext where not skip
  )
  select tid, i as pos, n as len, public.dm_norm(array_to_string(words[i:i + n - 1], ' ')) as run,
         lower(words[i - 1]) as prev_word, lower(words[i + n]) as next_word
    from w, generate_subscripts(words, 1) i, generate_series(1, 3) n
   where i + n - 1 <= array_length(words, 1);

  create table bld.rp_alias as
  select a.alias_norm, a.place_id, p.tier, up.district_id, up.upazila_id
    from pub_next.place_alias a
    join pub_next.place p using (place_id)
    join bld.place_up up using (place_id)
   where a.source <> 'acronym' and length(a.alias_norm) >= 4 and p.status = 'current'
     and p.tier in ('division', 'district', 'upazila', 'city_corporation', 'pourashava', 'union')
     and not exists (select 1 from bld.sharp_stop s where s.word = a.alias_norm);
  create index on bld.rp_alias (alias_norm);

  -- every run that is some place's name, the longest runs only
  create table bld.rp_hit as
  with h as (
    select distinct r.tid, r.pos, r.len, r.run, r.prev_word, r.next_word
      from bld.rp_run r where exists (select 1 from bld.rp_alias a where a.alias_norm = r.run)
  )
  select h.* from h
   where not exists (select 1 from h h2 where h2.tid = h.tid and h2.len > h.len
                       and h2.pos <= h.pos and h2.pos + h2.len >= h.pos + h.len);

  -- per text: the search area and the candidate places of every run (rules 3-6)
  create table bld.rp_out as
  with rec as (
    select i.id, i.txt, i.office_name, d.tid, d.road_text, i.office_district as office_district_id, i.districts as wl_districts
      from bld.rp_in i
      join bld.rp_dtext d on d.txt = i.txt and d.as_address = i.as_address and not d.skip
  ), runs as (
    select rec.*, h.pos, h.len, h.run, h.prev_word, h.next_word,
           exists (select 1 from bld.rp_alias a where a.alias_norm = h.run and a.tier in ('district', 'division')) as is_district
      from rec join bld.rp_hit h using (tid)
  ), text_districts as (
    select r.id, array_agg(distinct a.place_id) as named
      from runs r join bld.rp_alias a on a.alias_norm = r.run and a.tier = 'district'
     where r.is_district
     group by r.id
  ), scoped as (
    select r.*, td.named as named_districts,
           array_remove(coalesce(r.wl_districts, '{}') || r.office_district_id || coalesce(td.named, '{}'), null) as scope
      from runs r left join text_districts td using (id)
  ), cand as (
    select s.id, s.pos, s.run, s.is_district, a.place_id, a.tier, a.district_id, a.upazila_id
      from scoped s join bld.rp_alias a on a.alias_norm = s.run
     where case when s.is_district then a.tier = 'district' and cardinality(s.named_districts) = 1
                -- a text that names two or more districts describes a corridor or a list of
                -- districts: it gives districts at most, never one union or upazila of them
                else a.tier not in ('district', 'division') and a.district_id = any (s.scope) and not s.road_text
                     and coalesce(cardinality(s.named_districts), 0) <= 1 end
       -- a river or canal of that name ("Karnaphuli river"), or the "East" part of a split place
       and coalesce(s.next_word, '') !~ '^(river|nodi|nadi|khal|canal|channel|beel|bil|haor|hill|tila)$'
       and coalesce(s.prev_word, '') !~ '^(east|west|north|south|purba|paschim|uttar|dakshin|dakkhin|middle|madhya|central|upper|lower)$'
       -- a pourashava only when the text says pourashava: its bare name is usually the upazila's
       and (a.tier <> 'pourashava' or s.txt ~* '(pour|paur|pour|powr|pouro)[a-z]*s[a-z]*v?a\M|municipal')
       -- the office's own address
       and not (coalesce(public.dm_norm(regexp_replace(s.office_name, '[^a-zA-Z0-9ঀ-৿]+', ' ', 'g')), '') ~ ('(^| )' || regexp_replace(s.run, '([.*+?^${}()|\[\]\\])', '\\\1', 'g') || '( |$)'))
  ), resolved as (
    -- one place, or one place that holds all the others
    select c.id, c.pos, c.run, c.place_id, c.tier
      from cand c
     where not exists (
       select 1 from cand o
        where o.id = c.id and o.pos = c.pos and o.run = c.run and o.place_id <> c.place_id
          and not (o.district_id = c.place_id or o.upazila_id = c.place_id
                   or (select parent_id from pub_next.place where place_id = o.place_id) = c.place_id))
  ), sadar as (
    -- "Sadar" in a text that names one district (or, failing that, in the office's district)
    select s.id, -1 as pos, 'sadar'::text as run, min(p.place_id) as place_id, 'upazila'::text as tier
      from (select distinct id, txt, named_districts, office_district_id from scoped) s
      join pub_next.place p on p.tier = 'upazila' and p.status = 'current'
       and p.district_id = coalesce(case when cardinality(s.named_districts) = 1 then s.named_districts[1] end, s.office_district_id)
       and p.name_en ~* '\msadar\M'
     where s.txt ~* '\msadar\M'
     group by s.id having count(*) = 1
  )
  select r.id, r.pos, r.run, r.place_id, r.tier from resolved r
  union
  select s.id, s.pos, s.run, s.place_id, s.tier from sadar s
   where not exists (select 1 from resolved r join pub_next.place p using (place_id)
                      where r.id = s.id and p.tier in ('upazila', 'city_corporation'));

  -- A union with the same name as its upazila (Lohagara in Lohagara): the text more likely means
  -- the upazila, the larger and better-known place.
  -- (Not when that upazila is a Dhaka thana that is no longer a live unit: the union stays.)
  update bld.rp_out sp set place_id = u.place_id, tier = u.tier
    from pub_next.place un join pub_next.place u on u.place_id = un.parent_id
   where sp.place_id = un.place_id and un.tier = 'union' and u.status = 'current'
     and public.dm_skel(un.name_en) = public.dm_skel(u.name_en);

  -- City neighbourhoods often share a name with a rural union of the same district (Pahartali,
  -- Muradpur in Chattogram; Kandirpar in Cumilla). In a district with a city corporation a union
  -- counts only when the text also names its upazila, says "union" / "UP", or the record already
  -- has a place in that union's upazila (p4_places: the places of its rows at P4 or finer).
  delete from bld.rp_out sp
   using pub_next.place un
   where sp.place_id = un.place_id and un.tier = 'union'
     and exists (select 1 from pub_next.place cc where cc.tier = 'city_corporation' and cc.district_id = un.district_id)
     and not exists (select 1 from bld.rp_out o where o.id = sp.id and o.place_id = un.parent_id)
     and not exists (select 1 from bld.rp_in t where t.id = sp.id and t.txt ~* '\m(union|up|u/p)\M')
     and not exists (select 1 from bld.rp_in t where t.id = sp.id and un.parent_id = any (t.p4_places));
end $f$;

-- the texts --------------------------------------------------------------------------------------
create table bld.sharp_text as
select r.record_id, 'award_text'::text as source, btrim(pe.work_location) as txt, r.office_name
  from pub_next.record r
  join src.egp_award_page_extra pe on pe.tender_id = r.tender_id
 where r.kind = 'contract' and btrim(coalesce(pe.work_location, '')) <> ''
union all
select r.record_id, 'lot_text', btrim(l.location), r.office_name
  from pub_next.record r
  join src.egp_tender_lot l on l.tender_id = r.tender_id and l.lot_index = 1
 where r.kind = 'tender' and btrim(coalesce(l.location, '')) <> ''
union all
-- Round 2, R1: awards published outside e-GP that make a work of their own (32_place_sources.sql):
-- a BPPA report's delivery location (its "place of work", like the award page's), else the title.
-- One text per record.
select r.record_id,
       case when r.kind = 'bppa_award' and etl.blank(r.detail ->> 'delivery_location') is not null then 'award_text' else 'title_text' end,
       btrim(coalesce(case when r.kind = 'bppa_award' then etl.blank(r.detail ->> 'delivery_location') end, r.title_en, r.title_bn)),
       r.office_name
  from pub_next.record r join bld.x_own o using (record_id)
 where etl.kind_family(r.kind) = 'award'
   and btrim(coalesce(case when r.kind = 'bppa_award' then etl.blank(r.detail ->> 'delivery_location') end, r.title_en, r.title_bn, '')) <> '';

-- records that cannot be sharpened (already a pin or a road) are left out
delete from bld.sharp_text t
 where exists (select 1 from bld.record_place rp where rp.record_id = t.record_id and rp.precision <= 2);

-- A BPPA report's printed location that contradicts its title (third independent check of R1):
-- both are read, and when each names a place, no district is common to the two and the printed
-- location is the buying office's own district (the report printed where the office is:
-- "… at BNS Titumir, Khulna" printed "Dhaka" by a Dhaka office), the title is read instead. Not
-- when the location is elsewhere: "Sheikh Hasina Cantonment, Barishal" prints "Patuakhali", where
-- the cantonment is (16 reports; the first version of this rule, without the office test, moved
-- them to Barishal). The finding's own example, B-10043 ("… in Mirsarai EZ", printed "Barishal"
-- by a Dhaka office), is not caught: Mirsarai lies outside the search area of the reading (the
-- office's district and the districts the record names) - a question for L2's gazetteer.
drop table if exists bld.rp_in;
create table bld.rp_in as
select t.record_id || '#' || v.which as id, v.txt, max(rp.office_district_id) as office_district,
       array_agg(distinct up.district_id) filter (where rp.precision <= 5 and up.district_id is not null) as districts,
       t.office_name,
       array_agg(distinct rp.place_id) filter (where rp.precision <= 4 and rp.place_id is not null) as p4_places,
       false as as_address
  from bld.sharp_text t
  join pub_next.record r using (record_id)
 cross join lateral (values ('d', t.txt), ('t', btrim(coalesce(r.title_en, r.title_bn)))) v(which, txt)
  left join bld.record_place rp on rp.record_id = t.record_id
  left join bld.place_up up on up.place_id = rp.place_id
 where t.source = 'award_text' and r.kind = 'bppa_award' and coalesce(btrim(coalesce(r.title_en, r.title_bn)), '') <> ''
 group by t.record_id, v.which, v.txt, t.office_name;
select etl.read_place();
create table bld.sharp_title_first as
with p as (
  select split_part(o.id, '#', 1) as record_id, split_part(o.id, '#', 2) as which, up.district_id
    from bld.rp_out o join bld.place_up up using (place_id)
)
select p.record_id from p join bld.rp_in i on i.id = p.record_id || '#d'
 group by p.record_id, i.office_district
having count(*) filter (where which = 't') > 0 and count(*) filter (where which = 'd') > 0
   and not (array_agg(distinct district_id) filter (where which = 't') && array_agg(distinct district_id) filter (where which = 'd'))
   and array_agg(distinct district_id) filter (where which = 'd') = array[i.office_district];
update bld.sharp_text t set txt = btrim(coalesce(r.title_en, r.title_bn)), source = 'title_text'
  from bld.sharp_title_first f join pub_next.record r using (record_id)
 where t.record_id = f.record_id;
select count(*) as bppa_reports_read_by_title_not_location from bld.sharp_title_first;

-- the matcher's input: each record's text with the districts the warehouse found for it and its
-- office's district (the search area), the office's name and the places it already has at P4 or finer
drop table if exists bld.rp_in;
create table bld.rp_in as
select t.record_id as id, t.txt, max(rp.office_district_id) as office_district,
       array_agg(distinct up.district_id) filter (where rp.precision <= 5 and up.district_id is not null) as districts,
       t.office_name,
       array_agg(distinct rp.place_id) filter (where rp.precision <= 4 and rp.place_id is not null) as p4_places,
       false as as_address
  from bld.sharp_text t
  left join bld.record_place rp on rp.record_id = t.record_id
  left join bld.place_up up on up.place_id = rp.place_id
 group by t.record_id, t.txt, t.office_name;
select etl.read_place();
create table bld.sharp_pick as select id as record_id, pos, run, place_id, tier from bld.rp_out;

-- Rule 9: a record that names Rooppur Nuclear Power Plant (etl.names_rooppur_plant, 00_rules.sql) in
-- the location, its title, its project or its office is not in Ruppur union of Bera by the bare word:
-- "Rooppur" there is the plant's, in Ishwardi upazila. The pick becomes that upazila, so another
-- place the text names by its own word still counts (a union of Ishwardi replaces it, rule 7). Only
-- picks of that one union are looked at; the coarser place never makes a record more exact.
update bld.sharp_pick sp set place_id = ish.place_id, tier = ish.tier
  from pub_next.place un
  join pub_next.place bera on bera.place_id = un.parent_id and bera.tier = 'upazila' and bera.name_en = 'Bera'
  join pub_next.place ish on ish.district_id = un.district_id and ish.tier = 'upazila' and ish.name_en = 'Ishwardi' and ish.status = 'current',
       pub_next.record r
 where un.tier = 'union' and un.name_en = 'Ruppur'
   and sp.place_id = un.place_id and r.record_id = sp.record_id
   and etl.names_rooppur_plant(concat_ws(' | ',
         (select string_agg(t.txt, ' | ') from bld.sharp_text t where t.record_id = sp.record_id),
         r.title_en, r.title_bn, r.project_name, r.organization, r.office_name));

-- per record: the finest places, at most three, each finer than and inside what the record has
create table bld.sharp_new as
with picked as (
  select distinct sp.record_id, sp.place_id, p.tier, up.district_id, up.upazila_id, up.union_id,
         max(case when sp.run ~ ' ' then 2 else 1 end) over (partition by sp.record_id, sp.place_id) as words
    from bld.sharp_pick sp join pub_next.place p using (place_id) join bld.place_up up using (place_id)
), finest as (
  select pk.* from picked pk
   where not exists (select 1 from picked o where o.record_id = pk.record_id and o.place_id <> pk.place_id
                       and pk.place_id in (o.district_id, o.upazila_id, o.union_id,
                                           (select parent_id from pub_next.place where place_id = o.place_id)))
), counted as (
  select f.*, count(*) over (partition by f.record_id) as n_places from finest f
), have as (
  select rp.record_id, min(rp.precision) as best,
         array_agg(distinct up.district_id) filter (where rp.precision <= 5) as districts,
         array_agg(distinct up.upazila_id) filter (where rp.precision <= 4) as upazilas
    from bld.record_place rp left join bld.place_up up using (place_id)
   where rp.record_id in (select record_id from counted)
   group by rp.record_id
), judged as (
  select c.*, h.best, h.upazilas,
         coalesce(case c.tier when 'union' then 3 when 'district' then 5 else 4 end < h.best
                  and (h.upazilas is null or c.upazila_id = any (h.upazilas))
                  and (h.districts is null or c.district_id = any (h.districts)), false) as fits
    from counted c join have h using (record_id)
   where c.n_places <= 3
)
-- A text that names two or three places (none inside another) is used only when every one of
-- them can be: keeping one union of "Kasba Pourashava, Kharera UP" or of "Panka- Narayanpur"
-- would show a multi-site work as "somewhere in this union" (third independent check, 9 Dec
-- 2026: 114 records). The record then keeps what it had (the upazila holding them).
select j.record_id, j.place_id, j.tier, j.district_id, j.upazila_id, j.union_id,
       case j.tier when 'union' then 3 when 'district' then 5 else 4 end::smallint as precision,
       j.words, j.best,
       case when j.upazilas is not null and j.upazila_id = any (j.upazilas) then 'high'
            when j.words > 1 then 'high' else 'medium' end as confidence
  from judged j
 where j.fits and not exists (select 1 from judged o where o.record_id = j.record_id and not o.fits);

insert into bld.record_place (record_id, precision, place_id, evidence, confidence, source,
                              differs_from_office, office_district_id)
select n.record_id, n.precision, n.place_id,
       'text_' || n.tier, n.confidence, t.source,
       n.district_id is distinct from od.office_district_id, od.office_district_id
  from bld.sharp_new n
  join (select distinct record_id, source from bld.sharp_text) t using (record_id)
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id);

-- Review round 8 (10 Dec 2026): records with no place whose title names an upazila as such
-- ("… under Dohar Upazila of Dhaka District", "Moulovibazar District Kulaura Upazila", "Under
-- Upazila: Charghat"; 259 works, Tk 436 crore). The word says upazila, so a pourashava of the same
-- name (Dohar) does not make the name ambiguous; a name of several upazilas (Kaliganj) is the one in
-- the buying office's district, else not read. At most three upazilas.
create table bld.title_upazila as
with rec as (
  select rp.record_id, max(rp.office_district_id) as office_district_id
    from bld.record_place rp group by rp.record_id having min(rp.precision) = 6
), cand as (
  select rec.record_id, rec.office_district_id, ph.n, a.place_id, up.district_id
    from rec join pub_next.record r using (record_id)
    cross join lateral etl.upazila_phrases(concat_ws(' ', r.title_en, r.title_bn)) ph(n)
    join pub_next.place_alias a on a.alias_norm = ph.n and a.tier = 'upazila' and length(ph.n) >= 4
    join pub_next.place p on p.place_id = a.place_id and p.status = 'current'
    join bld.place_up up on up.place_id = a.place_id
   where not exists (select 1 from bld.sharp_stop s where s.word = ph.n)
     -- (in the district the title names, when it names one: "Nababganj upzilla of Dhaka District")
     and (up.district_id in (select a2.place_id from etl.district_phrases(concat_ws(' ', r.title_en, r.title_bn)) dp(n)
                               join pub_next.place_alias a2 on a2.alias_norm = dp.n and a2.tier = 'district')
          or not exists (select 1 from etl.district_phrases(concat_ws(' ', r.title_en, r.title_bn)) dp(n)
                           join pub_next.place_alias a2 on a2.alias_norm = dp.n and a2.tier = 'district'))
), named as (
  select c.record_id, c.n, c.place_id
    from cand c
   where (select count(distinct o.place_id) from cand o where o.record_id = c.record_id and o.n = c.n) = 1
      or (c.district_id = c.office_district_id
          and (select count(distinct o.place_id) from cand o where o.record_id = c.record_id and o.n = c.n and o.district_id = c.office_district_id) = 1)
)
select distinct record_id, place_id from named n
 where (select count(distinct o.place_id) from named o where o.record_id = n.record_id) <= 3;

insert into bld.record_place (record_id, precision, place_id, evidence, confidence, source,
                              differs_from_office, office_district_id)
select t.record_id, 4, t.place_id, 'title_upazila', 'medium', 'title_text',
       up.district_id is distinct from od.office_district_id, od.office_district_id
  from bld.title_upazila t
  join bld.place_up up using (place_id)
  left join (select record_id, max(office_district_id) as office_district_id from bld.record_place group by 1) od using (record_id);
select count(distinct record_id) as records_placed_by_title_upazila from bld.title_upazila;

\echo step 35 sharpening
select t.source, count(distinct t.record_id) as texts_read,
       count(distinct n.record_id) as records_sharpened,
       count(distinct n.record_id) filter (where n.precision = 3) as to_union,
       count(distinct n.record_id) filter (where n.precision = 4) as to_upazila,
       count(distinct n.record_id) filter (where n.precision = 5) as to_district
  from bld.sharp_text t left join bld.sharp_new n using (record_id)
 group by t.source;
