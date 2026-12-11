-- Step 32 (round 2, R1): the places of the other sources' records (12_sources.sql) that make a
-- work of their own. A record joined to an e-GP work or to a gov_projects project adds no place:
-- that work is placed by its own records. Places are areas only (P3-P6): none of these sources
-- prints coordinates or a road code, and no centre is ever drawn.
--   aid_project     the districts ERD's AIMS lists for the project (P5 each); more than ten
--                   districts is a national programme, not placed (P6, project_wider_area)
--   relief_order    the upazilas (P4) and districts (P5) the order names (warehouse reading of the
--                   order's title and text), the same limit of ten
--   relief_local    the office's own area: an upazila project implementation office's upazila
--                   (P4), a district relief office's district (P5) - the programmes these offices
--                   run are carried out there, as a council portal's works are in its council
--   agency_project  the upazila the list prints (BWDB), when the name is one upazila's
--   adp_project, ecnec_approval, agency_project: also the places their title names (step 30)
--   awards (wb_award, wb_contract, aiib_contract, mdb_award, bppa_award, bppa_noa): not placed
--                   here (P6, with the buying office's district for a BPPA report); step 35 reads
--                   their title and the report's delivery location with the sharpening rules
-- Evidence codes start with the source, so the work page can say where the place came from.

drop table if exists bld.x_own, bld.x_place;
\timing on

-- the records whose work is an R1 work
create table bld.x_own as
select x.record_id, x.kind, x.detail, x.title_bn, x.title_en
  from bld.x_record x join bld.member m using (record_id)
 where exists (select 1 from bld.x_record r where r.record_id = m.root_id);
alter table bld.x_own add primary key (record_id);

-- current places by every spelling (not acronyms), with tier and district
create temporary table x_alias as
select a.alias_norm, a.place_id, p.tier, up.district_id
  from pub_next.place_alias a
  join pub_next.place p using (place_id)
  join bld.place_up up using (place_id)
 where coalesce(a.source, '') <> 'acronym' and p.status = 'current' and length(a.alias_norm) >= 3;
create index on x_alias (alias_norm);

create table bld.x_place (record_id text, precision smallint, place_id text, evidence text, confidence text,
                          office_district_id text);

-- ERD aid projects: the districts listed
with d as (
  select o.record_id, btrim(n) as name
    from bld.x_own o, unnest(string_to_array(o.detail ->> 'districts_as_printed', ';')) n
   where o.kind = 'aid_project' and btrim(n) <> ''
), m as (
  select d.record_id, d.name, (select min(a.place_id) from x_alias a where a.alias_norm = public.dm_norm(d.name) and a.tier = 'district'
                               having count(distinct a.place_id) = 1) as place_id
    from d
)
insert into bld.x_place
select record_id, 5, place_id, 'aid_project_districts', 'high', null from m
 where place_id is not null
   and (select count(distinct m2.place_id) from m m2 where m2.record_id = m.record_id) <= 10;
insert into bld.x_place
select o.record_id, 6, null, 'project_wider_area', null, null
  from bld.x_own o
 where o.kind = 'aid_project'
   and (select count(*) from unnest(string_to_array(o.detail ->> 'districts_as_printed', ';')) n where btrim(n) <> '') > 10
   and not exists (select 1 from bld.x_place p where p.record_id = o.record_id);

-- DDM relief orders: the districts and upazilas named
with dn as (
  select o.record_id, (select min(a.place_id) from x_alias a where a.alias_norm = public.dm_norm(n) and a.tier = 'district'
                       having count(distinct a.place_id) = 1) as district_id
    from bld.x_own o, jsonb_array_elements_text(coalesce(o.detail -> 'districts_named', '[]')) n
   where o.kind = 'relief_order'
), un as (
  select o.record_id, n as name
    from bld.x_own o, jsonb_array_elements_text(coalesce(o.detail -> 'upazilas_named', '[]')) n
   where o.kind = 'relief_order'
), um as (
  -- an upazila of a district the order names, else the one upazila of that name in the country
  select un.record_id,
         coalesce((select min(a.place_id) from x_alias a
                    where a.alias_norm = public.dm_norm(un.name) and a.tier = 'upazila'
                      and a.district_id in (select district_id from dn where dn.record_id = un.record_id)
                   having count(distinct a.place_id) = 1),
                  (select min(a.place_id) from x_alias a
                    where a.alias_norm = public.dm_norm(un.name) and a.tier = 'upazila'
                      and not exists (select 1 from dn where dn.record_id = un.record_id and dn.district_id is not null)
                   having count(distinct a.place_id) = 1)) as place_id
    from un
), places as (
  select record_id, place_id, 4 as precision from um where place_id is not null
  union
  select dn.record_id, dn.district_id, 5 from dn
   where dn.district_id is not null
     and not exists (select 1 from um join bld.place_up up using (place_id)
                      where um.record_id = dn.record_id and up.district_id = dn.district_id)
)
insert into bld.x_place
select p.record_id, p.precision, p.place_id, 'relief_order_places', 'medium', null from places p
 where (select count(*) from places p2 where p2.record_id = p.record_id) <= 10;
insert into bld.x_place
select o.record_id, 6, null, 'project_wider_area', null, null
  from bld.x_own o
 where o.kind = 'relief_order'
   and jsonb_array_length(coalesce(o.detail -> 'districts_named', '[]')) + jsonb_array_length(coalesce(o.detail -> 'upazilas_named', '[]')) > 10
   and not exists (select 1 from bld.x_place p where p.record_id = o.record_id);

-- district relief and upazila project implementation offices: their own area
with o as (
  select o.record_id, o.detail ->> 'source' as src,
         (select min(a.place_id) from x_alias a where a.alias_norm = public.dm_norm(o.detail ->> 'district_as_printed') and a.tier = 'district'
          having count(distinct a.place_id) = 1) as district_id,
         o.detail ->> 'upazila_as_printed' as upazila
    from bld.x_own o where o.kind = 'relief_local'
), u as (
  select o.*, (select min(a.place_id) from x_alias a
                where a.alias_norm = public.dm_norm(o.upazila) and a.tier in ('upazila', 'city_corporation') and a.district_id = o.district_id
               having count(distinct a.place_id) = 1) as upazila_id
    from o
)
insert into bld.x_place
select record_id,
       case when upazila_id is not null and src like 'Upazila%' then 4 else 5 end,
       case when upazila_id is not null and src like 'Upazila%' then upazila_id else district_id end,
       case when upazila_id is not null and src like 'Upazila%' then 'relief_office_upazila' else 'relief_office_district' end,
       'medium', district_id
  from u where district_id is not null;

-- agency lists: each upazila printed (one upazila of that name in the country). A list of several
-- ("চুয়াডাঙ্গা সদর, দামুড়হুদা, মুজিবনগর") places the work in each, at most ten, as a relief order's
-- named upazilas are (independent check of R1: such rows were P6, "not stated"). Only when every
-- name printed is read: "ঘিওর, দৌলতপুর, শিবালয়" (দৌলতপুর is an upazila of three districts) was
-- "somewhere in these 2 places", which the list does not say (second independent check of R1).
with parts as (
  select o.record_id, btrim(pt.part) as part
    from bld.x_own o
   cross join lateral regexp_split_to_table(o.detail ->> 'location_as_printed', '\s*(,|;|/|\s+ও\s+|\s+এবং\s+|\s+and\s+)\s*') pt(part)
   where o.kind = 'agency_project' and btrim(pt.part) <> ''
), rd as (
  select p.record_id, p.part,
         (select min(a.place_id) from x_alias a
           where a.alias_norm = public.dm_norm(regexp_replace(p.part, '\s*উপজেলা\s*$', ''))
             and a.tier = 'upazila'
          having count(distinct a.place_id) = 1) as place_id
    from parts p
)
insert into bld.x_place
select distinct r.record_id, 4, r.place_id, 'agency_list_upazila', 'medium', null::text
  from rd r
 where r.place_id is not null
   and r.record_id in (select record_id from rd group by record_id
                        having count(*) <= 10 and count(*) = count(place_id));

-- the buying office's district of a BPPA report (the search area of step 35, never a place)
create temporary table x_office_district as
select o.record_id,
       (select min(a.place_id) from x_alias a where a.alias_norm = public.dm_norm(o.detail ->> 'procuring_entity_district') and a.tier = 'district'
        having count(distinct a.place_id) = 1) as district_id
  from bld.x_own o where o.kind = 'bppa_award';

-- everything else of an R1 work, and the awards: not placed (yet)
insert into bld.x_place
select o.record_id, 6, null, 'not_stated', null, od.district_id
  from bld.x_own o left join x_office_district od using (record_id)
 where not exists (select 1 from bld.x_place p where p.record_id = o.record_id)
   and not exists (select 1 from bld.g_text g where g.record_id = o.record_id);

insert into bld.record_place (record_id, precision, place_id, evidence, confidence, source, differs_from_office, office_district_id)
select record_id, precision, place_id, evidence, confidence, 'warehouse',
       case when office_district_id is not null and place_id is not null then office_district_id is distinct from
              (select district_id from bld.place_up up where up.place_id = x.place_id) end,
       office_district_id
  from bld.x_place x;
analyze bld.record_place;

\echo step 32 places of the other sources (round 2, R1)
select o.kind, rp.precision, rp.evidence, count(distinct rp.record_id) as records
  from bld.x_own o join bld.record_place rp using (record_id)
 group by 1, 2, 3 order by 1, 2, 3;
