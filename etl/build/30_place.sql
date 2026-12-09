-- Step 30: where each record's work is, before sharpening: bld.record_place, one row per record
-- and place, with honest precision (docs/DATA.md §5):
--   P1  typed GPS point (work_location precision 'point': gps_confirmed / gps_only)
--   P2  LGED road code found in the road map (precision 'road', road_in_map)
--   P3  union (precision 'union'); a pin's union by point-in-outline
--   P4  upazila, city corporation (precision 'upazila' / 'city_corporation'), pourashava
--   P5  district
--   P6  not placed ('not_stated', 'national')
-- Portal works are placed by the portal they were listed on (a union portal lists that union's
-- works); ADP projects by their district field. Every row carries its place and every ancestor
-- id up to the district (union_id holds a union or a pourashava, the tier below the upazila).

drop table if exists bld.place_cur, bld.place_up, bld.record_place, bld.wl_point, bld.wl_point_up, bld.wl_point_sub, bld.wl_point_place, bld.portal_place, bld.scattered_road_part,
  bld.wl_point_flag, bld.wl_text_cand, bld.wl_text, bld.wl_text_unconfirmed, bld.wl_text_token, bld.wl_unnamed, bld.alias_cur;
\timing on

-- Places that are no longer current (docs/DATA.md "Places as built": Dhaka thanas reclassified
-- into the city corporations, unions converted to pourashavas, dissolved pourashavas) stand for
-- their successor: nothing is listed under a place that is not a live unit. The warehouse still
-- files works under them (9,577 Dhaka works under Banani, Demra … thanas on 9 Dec 2026).
create table bld.place_cur as
select place_id, case when status <> 'current' and successor_id is not null then successor_id else place_id end as cur_id
  from pub_next.place;
alter table bld.place_cur add primary key (place_id);
do $$
begin
  if exists (select 1 from bld.place_cur c join pub_next.place s on s.place_id = c.cur_id
              where c.cur_id <> c.place_id and s.status <> 'current') then
    raise exception 'a successor place is not current itself (pub_next.place.successor_id)';
  end if;
end $$;

-- place tree lookup: for every place, the union / upazila / district it lies in (a union whose
-- upazila was reclassified into a city corporation lies in that city corporation)
create table bld.place_up as
select p.place_id, p.tier,
       case when p.tier in ('union', 'pourashava') then p.place_id end as union_id,
       case when p.tier in ('upazila', 'city_corporation') then p.place_id
            when p.tier in ('union', 'pourashava') then pc.cur_id end as upazila_id,
       case when p.tier = 'district' then p.place_id else p.district_id end as district_id
  from pub_next.place p
  left join bld.place_cur pc on pc.place_id = p.parent_id;
alter table bld.place_up add primary key (place_id);

create table bld.record_place (
  record_id text not null,
  precision smallint not null,
  place_id text,
  geom geometry(Geometry, 4326),
  road_code text,
  evidence text,
  confidence text,
  source text not null,
  differs_from_office bool,
  office_district_id text,
  conflict text
);

-- warehouse work_location ---------------------------------------------------------------------
-- Pins: the union / upazila the point falls in by DeshMap's own outlines, so a pin always lies
-- inside the place it is listed under; where no outline holds it, the warehouse's area.
create table bld.wl_point as
select w.kind, w.record_id, w.place_seq, st_setsrid(st_point(w.lon, w.lat), 4326) as pt
  from src.work_location w where w.precision = 'point' and w.lat is not null and w.lon is not null;
create index on bld.wl_point using gist (pt);

-- Driven by the outline (one polygon against many points) so PostGIS reuses the prepared polygon.
create table bld.wl_point_up as
select distinct on (pt.kind, pt.record_id, pt.place_seq) pt.kind, pt.record_id, pt.place_seq, p.place_id
  from pub_next.place p join bld.wl_point pt on st_intersects(p.geom, pt.pt)
 where p.tier in ('upazila', 'city_corporation') and p.status = 'current'
 order by pt.kind, pt.record_id, pt.place_seq, p.place_id;
create table bld.wl_point_sub as
select distinct on (pt.kind, pt.record_id, pt.place_seq) pt.kind, pt.record_id, pt.place_seq, p.place_id, p.parent_id
  from pub_next.place p join bld.wl_point pt on st_intersects(p.geom, pt.pt)
 where p.tier in ('union', 'pourashava') and p.status = 'current'
 order by pt.kind, pt.record_id, pt.place_seq, (p.tier = 'union') desc, p.place_id;
create table bld.wl_point_place as
select u.kind, u.record_id, u.place_seq,
       case when s.parent_id = u.place_id then s.place_id else u.place_id end as place_id
  from bld.wl_point_up u
  left join bld.wl_point_sub s using (kind, record_id, place_seq);
create index on bld.wl_point_place (kind, record_id, place_seq);

-- A road code the source reused far apart (pub.road.scattered): only the pieces of the line that
-- touch the upazila the record names; none -> the record stays at that upazila (P4).
create table bld.scattered_road_part as
with pairs as (
  select distinct w.road_code, w.upazila_area_id as upazila_id
    from src.work_location w join pub_next.road r using (road_code)
   where w.precision = 'road' and w.road_in_map and r.scattered
), parts as (
  select pr.road_code, pr.upazila_id, d.geom
    from pairs pr join pub_next.road r using (road_code), st_dump(r.geom) d
)
select pa.road_code, pa.upazila_id, st_multi(st_collect(pa.geom))::geometry(MultiLineString, 4326) as geom
  from parts pa join pub_next.place p on p.place_id = pa.upazila_id
 where st_intersects(pa.geom, p.geom)
 group by pa.road_code, pa.upazila_id;
create index on bld.scattered_road_part (road_code, upazila_id);

-- Pins that are not a site (independent check, 9 Dec 2026). Two kinds are not drawn:
--  * shared_point: one coordinate (to 5 decimals, about 1 m) given to records of two or more
--    works that the warehouse's own text reading puts in two or more different unions - a
--    default the office typed for everything (25.09468, 88.59655 carries 16 works naming
--    Patari, Aihai, Shironti and Sapahar unions; 110 + 24 such points). Each record keeps the
--    union its text names (P3), else the upazila (P4).
--  * coarse_point: latitude and longitude both typed with at most 2 decimals (about 1 km): the
--    union or pourashava the point falls in (P3 / P4), else its upazila.
create table bld.wl_point_flag as
with p as (
  select w.kind, w.record_id, w.place_seq, w.union_area_id, w.lon, w.lat,
         round(w.lon::numeric, 5) as x, round(w.lat::numeric, 5) as y,
         coalesce(m.root_id, w.kind || ':' || w.record_id) as root_id
    from src.work_location w
    left join bld.member m
      on m.record_id = case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no
   where w.precision = 'point' and w.lat is not null and w.lon is not null
), shared as (
  select x, y from p group by x, y
  having count(distinct root_id) >= 2 and count(distinct union_area_id) >= 2
)
select p.kind, p.record_id, p.place_seq,
       case when s.x is not null then 'shared_point' else 'coarse_point' end as flag
  from p left join shared s using (x, y)
 where s.x is not null
    or (p.lon::numeric = round(p.lon::numeric, 2) and p.lat::numeric = round(p.lat::numeric, 2));
alter table bld.wl_point_flag add primary key (kind, record_id, place_seq);

-- Places read from the record's text whose name is not in the text (independent check, 9 Dec
-- 2026): the warehouse read "Mirpur" (Dhaka, Kushtia) as Meherpur district, 11,886 rows, and
-- "Mirpur Thana, Dhaka" as Meherpur Sadar upazila. For a text-read row (evidence
-- district_in_text, named_district, lot_district, named_upazila, upazila_in_text, lot_location)
-- outside the office's district, the place must be named in the record's text (title,
-- description, package text, lot location and identification, award-page location): one of its
-- aliases as words, or a spelling close to one - inside a joined word ("meherpurpabna"), one
-- letter off, the same consonant skeleton (dm_skel: "borkol" = Barkal), or two letters off (three
-- for names of 9+ letters) - but a word that is itself the exact name of a place outside that
-- district is that place, not a misspelling ("mirpur" is not "meherpur"). A row that fails
-- is not used (P6, evidence place_name_not_in_text). Measured on 9 Dec 2026: 11,886 of
-- 82,081 district_in_text rows fail, 11,878 of them Meherpur.
create table bld.alias_cur as
select a.alias_norm, a.place_id, coalesce(p.district_id, p.place_id) as district_id
  from pub_next.place_alias a join pub_next.place p using (place_id)
 where p.status = 'current' and coalesce(a.source, '') <> 'acronym';
create index on bld.alias_cur (alias_norm);

create table bld.wl_text_cand as
select w.kind, w.record_id, w.place_seq,
       case when w.precision = 'district' then w.district_area_id else w.upazila_area_id end as place_id,
       case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no as rid
  from src.work_location w
 where w.evidence in ('district_in_text', 'named_district', 'lot_district', 'named_upazila', 'upazila_in_text', 'lot_location')
   and w.precision in ('district', 'upazila')
   and w.district_area_id is distinct from w.office_district_area_id;
create index on bld.wl_text_cand (rid);

create table bld.wl_text as
select r.record_id as rid,
       ' ' || public.dm_norm(concat_ws(' ', r.title_en, r.title_bn, r.description, r.project_name,
         r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots', r.detail ->> 'package_name',
         r.detail ->> 'contract_description', r.detail ->> 'ref_title', r.detail ->> 'work_location',
         (select string_agg(concat_ws(' ', l.location, l.identification), ' ') from src.egp_tender_lot l
           where l.tender_id = r.tender_id))) || ' ' as txt
  from pub_next.record r
 where r.record_id in (select rid from bld.wl_text_cand);
alter table bld.wl_text add primary key (rid);

create table bld.wl_text_unconfirmed as
select c.*, t.txt, coalesce(pl.district_id, c.place_id) as cand_district
  from bld.wl_text_cand c join bld.wl_text t using (rid)
  left join pub_next.place pl on pl.place_id = c.place_id
 where not exists (select 1 from pub_next.place_alias a
                    where a.place_id = c.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 3
                      and t.txt like '% ' || a.alias_norm || ' %');

-- the words and word pairs (spaced and joined) of those texts
create table bld.wl_text_token as
select u.kind, u.record_id, u.place_seq, u.place_id, u.cand_district, x.tok
  from bld.wl_text_unconfirmed u, lateral (
    with w as (select w, lead(w) over (order by i) as w2
                 from unnest(string_to_array(btrim(u.txt), ' ')) with ordinality q(w, i))
    select w as tok from w where length(w) >= 4
    union select regexp_replace(w, '[0-9]+', '', 'g') from w where w ~ '[0-9]' and length(regexp_replace(w, '[0-9]+', '', 'g')) >= 4
    union select w || ' ' || w2 from w where w2 is not null
    union select w || w2 from w where w2 is not null
  ) x;

create table bld.wl_unnamed as
select u.kind, u.record_id, u.place_seq
  from bld.wl_text_unconfirmed u
 where not exists (
   select 1 from bld.wl_text_token t
     join pub_next.place_alias a on a.place_id = t.place_id and coalesce(a.source, '') <> 'acronym' and length(a.alias_norm) >= 4
    where t.kind = u.kind and t.record_id = u.record_id and t.place_seq = u.place_seq
      and ((length(a.alias_norm) >= 6 and position(a.alias_norm in t.tok) > 0)
           -- (the length test first: it is cheap and halves the time)
           or (abs(length(t.tok) - length(a.alias_norm)) <= 3
               and (levenshtein(t.tok, a.alias_norm) <= 1
                    or ((levenshtein(t.tok, a.alias_norm) <= case when length(a.alias_norm) >= 9 then 3 when length(a.alias_norm) >= 7 then 2 else 1 end
                         or (length(public.dm_skel(t.tok)) >= 3 and public.dm_skel(t.tok) = public.dm_skel(a.alias_norm)))
                        and not exists (select 1 from bld.alias_cur o
                                         where o.alias_norm = t.tok and o.place_id <> t.place_id and o.district_id <> t.cand_district))))));
alter table bld.wl_unnamed add primary key (kind, record_id, place_seq);

insert into bld.record_place
select case w.kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || w.record_no,
       case
         when un.record_id is not null then 6
         when w.precision = 'point' and fl.flag = 'shared_point' then case when w.union_area_id is not null then 3 else 4 end
         when w.precision = 'point' and fl.flag = 'coarse_point' then
           case when pt.tier = 'union' then 3 when pt.tier is not null then 4 when w.union_area_id is not null then 3 else 4 end
         else case w.precision
         when 'point' then 1
         when 'road' then case when r.road_code is not null and (not r.scattered or rg.geom is not null) then 2 else 4 end
         when 'union' then 3
         when 'upazila' then 4 when 'city_corporation' then 4
         when 'district' then 5
         else 6 end end,
       case
         when un.record_id is not null then null
         when w.precision = 'point' and fl.flag = 'shared_point' then coalesce(w.union_area_id, w.upazila_area_id, pu.place_id, w.area_id)
         when w.precision = 'point' and fl.flag = 'coarse_point' then coalesce(pp.place_id, w.union_area_id, w.upazila_area_id, w.area_id)
         else case w.precision
         when 'point' then coalesce(pp.place_id, w.area_id)
         when 'road' then w.upazila_area_id
         when 'union' then w.union_area_id
         when 'upazila' then w.upazila_area_id
         when 'city_corporation' then w.area_id
         when 'district' then w.district_area_id end end,
       case when un.record_id is not null or fl.flag is not null then null
            else case w.precision
         when 'point' then st_setsrid(st_point(w.lon, w.lat), 4326)
         when 'road' then case when r.scattered then rg.geom else r.geom end end end,
       case when w.precision = 'road' and un.record_id is null then w.road_code end,
       case when un.record_id is not null then 'place_name_not_in_text'
            when w.precision = 'point' and fl.flag is not null then fl.flag
            when w.precision = 'road' and r.scattered and rg.geom is null then 'road_code_scattered_outside_upazila'
            else w.evidence end,
       w.confidence, 'warehouse', w.differs_from_office, w.office_district_area_id, w.conflict
  from src.work_location w
  left join bld.wl_point_place pp on pp.kind = w.kind and pp.record_id = w.record_id and pp.place_seq = w.place_seq
  left join pub_next.road r on w.precision = 'road' and w.road_in_map and r.road_code = w.road_code
  -- A road code the source reused far apart: keep only the pieces in the upazila the record names.
  left join bld.scattered_road_part rg on rg.road_code = w.road_code and rg.upazila_id = w.upazila_area_id
  left join bld.wl_point_flag fl on w.precision = 'point' and fl.kind = w.kind and fl.record_id = w.record_id and fl.place_seq = w.place_seq
  left join pub_next.place pt on pt.place_id = pp.place_id
  left join bld.wl_point_up pu on pu.kind = w.kind and pu.record_id = w.record_id and pu.place_seq = w.place_seq
  left join bld.wl_unnamed un on un.kind = w.kind and un.record_id = w.record_id and un.place_seq = w.place_seq
 where w.kind in ('contract', 'tender', 'plan_package');

-- portal works: the portal's union (hostname alias, else BBS code, else the union name in the
-- host inside the portal's upazila), else the portal's upazila ------------------------------------
create table bld.portal_place as
with hosts as (
  select distinct w.host, w.level from bld.local_work w
), by_alias as (
  select h.host, a.area_id
    from hosts h join src.area_alias a on a.source = 'hostname' and a.alias_norm = lower(h.host)
), npo as (
  select h.host, h.level, po.division_bbs, po.district_bbs, po.upazila_bbs, po.union_bbs
    from hosts h join src.national_portal_office po on po.subdomain = h.host
), by_code as (
  select n.host, p.place_id as area_id
    from npo n join pub_next.place p
      on p.pcode = 'BD' || n.division_bbs || n.district_bbs || n.upazila_bbs || n.union_bbs and p.tier = 'union'
   where n.level = 'union' and n.union_bbs is not null
), upz as (
  select n.host, p.place_id as upazila_id
    from npo n join pub_next.place p
      on p.pcode = 'BD' || n.division_bbs || n.district_bbs || n.upazila_bbs and p.tier = 'upazila'
), by_name as (
  select u.host, min(un.place_id) as area_id
    from upz u
    join pub_next.place un on un.parent_id = u.upazila_id and un.tier = 'union'
    join pub_next.place_alias a on a.place_id = un.place_id
   where a.alias_norm = public.dm_norm(regexp_replace(split_part(u.host, '.', 1), 'up$', ''))
   group by u.host having count(distinct un.place_id) = 1
), host_parts as (
  -- "panchgaonup.moulvibazar.gov.bd", "3nopaharpurup.naogaon.gov.bd", "chougachhaup5.jessore.gov.bd":
  -- the district is the label before gov.bd, the council's name the first label
  select h.host, h.level,
         public.dm_norm(substring(h.host from '\.([a-z]+)\.gov\.bd$')) as district_label,
         public.dm_norm(regexp_replace(regexp_replace(split_part(h.host, '.', 1), '^[0-9]+no', ''), '(up|upazila)?[0-9]*$', '')) as name_label
    from hosts h
), host_district as (
  select hp.host, min(a.place_id) as district_id
    from host_parts hp join pub_next.place_alias a on a.alias_norm = hp.district_label and a.tier = 'district'
   group by hp.host having count(distinct a.place_id) = 1
), by_district_name as (
  -- the council's name inside the host's district (2,374 portal works were unplaced on 9 Dec 2026:
  -- the portal list's BBS codes for them do not meet a place)
  select hd.host, min(p.place_id) as area_id
    from host_district hd join host_parts hp using (host)
    join pub_next.place p on p.district_id = hd.district_id and p.status = 'current'
     and p.tier = case when hp.level = 'union' then 'union' else 'upazila' end
    join pub_next.place_alias a on a.place_id = p.place_id and a.alias_norm = hp.name_label
   where length(hp.name_label) >= 3
   group by hd.host having count(distinct p.place_id) = 1
)
select h.host, h.level,
       coalesce(ba.area_id, bc.area_id, bn.area_id, u.upazila_id, dn.area_id, hd.district_id) as place_id,
       case when ba.area_id is not null then 'portal_hostname'
            when bc.area_id is not null then 'portal_bbs_code'
            when bn.area_id is not null then 'portal_host_union_name'
            when u.upazila_id is not null then 'portal_upazila'
            when dn.area_id is not null then 'portal_host_name_in_district'
            when hd.district_id is not null then 'portal_host_district' end as evidence
  from hosts h
  left join by_alias ba on ba.host = h.host
  left join by_code bc on bc.host = h.host
  left join by_name bn on bn.host = h.host
  left join upz u on u.host = h.host
  left join by_district_name dn on dn.host = h.host
  left join host_district hd on hd.host = h.host;

insert into bld.record_place
select w.record_id,
       case when pp.place_id is null then 6 when pl.tier in ('union') then 3 when pl.tier = 'district' then 5 else 4 end,
       pp.place_id, null, null, coalesce(pp.evidence, 'portal_unknown'),
       case when pp.evidence in ('portal_hostname', 'portal_bbs_code') then 'high'
            when pp.evidence is not null then 'medium' end,
       'portal', null, up.district_id, null
  from bld.local_work w
  left join bld.portal_place pp on pp.host = w.host
  left join pub_next.place pl on pl.place_id = pp.place_id
  left join bld.place_up up on up.place_id = pp.place_id;

-- ADP projects: the district field ('National' = not placed)
insert into bld.record_place
select 'G-' || g.id,
       case when d.place_id is null then 6 else 5 end,
       d.place_id, null, null, case when d.place_id is null then 'not_stated' else 'project_district' end,
       case when d.place_id is not null then 'medium' end, 'warehouse', null, null, null
  from src.gov_projects g
  left join lateral (
    select min(a.place_id) as place_id from pub_next.place_alias a
     where a.alias_norm = public.dm_norm(g.district) and a.tier = 'district'
    having count(distinct a.place_id) = 1) d on true;

-- tenders captured after the warehouse's nightly location build have no row yet: not placed
insert into bld.record_place (record_id, precision, source, evidence)
select r.record_id, 6, 'warehouse', 'no_location_yet'
  from pub_next.record r
 where r.kind in ('tender', 'contract', 'plan')
   and not exists (select 1 from bld.record_place rp where rp.record_id = r.record_id);

-- a place that is not current -> its successor (bld.place_cur). A union converted to a
-- pourashava becomes that pourashava, which is P4 like every pourashava.
update bld.record_place rp
   set place_id = c.cur_id,
       precision = case when rp.precision = 3 and s.tier = 'pourashava' then 4 else rp.precision end,
       evidence = case when rp.precision = 3 and s.tier = 'pourashava' then 'union_converted_to_pourashava' else rp.evidence end
  from bld.place_cur c join pub_next.place s on s.place_id = c.cur_id
 where c.place_id = rp.place_id and c.cur_id <> c.place_id;

-- A road line that runs nowhere near the upazila the record names (more than about 2 km from
-- its outline; 923 rows on 9 Dec 2026, up to 35 km away: "Road ID 333325073 … Upazila
-- Kaliakoir" drawn in Kaliganj) is not drawn: either the code or the upazila is wrong, so the
-- record stays at the named upazila (P4). Closer than that is outline noise along a border.
update bld.record_place rp
   set precision = 4, geom = null, evidence = 'road_far_from_named_upazila'
  from pub_next.place p
 where rp.precision = 2 and rp.source = 'warehouse' and p.place_id = rp.place_id
   and p.geom is not null and not st_dwithin(rp.geom, p.geom, 0.02);

-- office district for every e-GP record (the same on all its rows)
update bld.record_place rp set office_district_id = o.office_district_id
  from (select distinct on (kind, record_no) case kind when 'contract' then 'C-' when 'tender' then 'T-' else 'P-' end || record_no as record_id,
               office_district_area_id as office_district_id
          from src.work_location order by kind, record_no, place_seq) o
 where o.record_id = rp.record_id and rp.office_district_id is null;

create index on bld.record_place (record_id);
analyze bld.record_place;

\echo step 30 record places (before sharpening)
select left(record_id, 1) as kind, precision, count(*) as rows, count(distinct record_id) as records,
       count(geom) as with_geom
  from bld.record_place group by 1, 2 order by 1, 2;
