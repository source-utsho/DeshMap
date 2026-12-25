-- Step 37 (after 37_compound.sql, before 37_loc_agent.sql and 37_rhd.sql): method 11, LGED's urban
-- schemes (docs/LOCATE.md "Method 11 — LGED urban schemes", card LG1). Reads src.lgcrrp_scheme,
-- the schemes of LGED's urban programme (LGCRRP) with the line or marker each town's engineer drew
-- on the programme's site, copied once on 25 Dec 2026 before the site closes on 31 Dec (licence lgcrrp-mis: a
-- private matching aid, never in a file or an API: src/lib/loc/licence.ts). Writes bld.lgcrrp_*
-- (everything read and decided: the yields and the gate's sample come from there) and, only while
-- the gate lgcrrp_scheme is on, one row per passing scheme drawing to bld.record_place.
--   which records  e-GP records (no award, order or project kind) whose package number reads as the
--                  programme's (etl.lgcrrp_key; prefix LGCRRP give or take two letters)
--   the match      the record's package key equals a copied package's (town, year, kind, number,
--                  suffix); or e-GP left the kind out and the copy has one package of that town,
--                  year and number; or the town is spelt a letter or two apart (5 letters or more),
--                  one such package only, and the copied schemes' contracted amounts add up to an
--                  e-GP contract's value within 1%
--   the check      per scheme drawing, etl.lgcrrp_verdict: (1) the engineer ticked it correct;
--                  (2) the whole drawing (every line, every marker) inside one upazila the work's
--                  records name at P3/P4 (which may be the buying office's own: office_upazila);
--                  (3) where both exist, the drawn length 0.8 to 1.25 of the stated
--   and            the site's district for the scheme agrees with that upazila's district (a town
--                  name stands in two districts; the key has none)
--   then           a work already drawn (a pin or a line from any record) is left as it is; a work
--                  whose records match two packages is refused; a marker is a pin only alone (one
--                  point, not on a place's centre, not a safeguard, mechanical, electrical or
--                  signboard item); each passing scheme is its own row (a line P2, a marker P1),
--                  never one merged shape; its how says how many of the package's schemes are drawn
--   since the     (first gate read, 188 of 200, 25 Dec 2026) the scheme's own name must not
--   first read    contradict the drawing: a name's stated length (etl.lgcrrp_name_m) agrees with the
--                 drawn one; a line in parts far apart, or naming two wards, has a photo by each part;
--                 a marker's name names one place; the work's complete title names the scheme; a
--                 stated figure in a count unit is no length
--   since the     (second gate read, 190 of 200) a name of several pieces (etl.lgcrrp_name_pieces)
--   second read   needs as many separate drawn parts, a photo by each; the length the work's own
--                 title item states for the scheme (etl.lgcrrp_title_item_m) agrees with the drawn one
--   since the     (third gate read, 184 of 200) a line is drawn only on positive agreement: a length
--   third read    witness independent of the drawing (the name's or the title item's), every one
--                 within 15%; no sibling's length nearer the drawing; no more separate parts than
--                 the name's pieces, each with its own photo; no line for an item that is no site
--   photo tier     the engineer's nearest photo position to the drawing (etl.lgcrrp_photo_tier);
--                  the gate's threshold "tiers" names the tiers drawn (none named: A only)
-- Variables (for a private run): b (bld), pn (pub_next), sx (src).

\set ON_ERROR_STOP on
\if :{?b}
\else
\set b bld
\endif
\if :{?pn}
\else
\set pn pub_next
\endif
\if :{?sx}
\else
\set sx src
\endif

drop table if exists :b.lgcrrp_sch, :b.lgcrrp_pkg, :b.lgcrrp_rec, :b.lgcrrp_key_match, :b.lgcrrp_pair, :b.lgcrrp_work,
  :b.lgcrrp_judged;
delete from :b.record_place where method = 'lgcrrp_scheme';
\timing on

select to_regclass(:'sx' || '.lgcrrp_scheme') is not null as have_lgcrrp \gset
\if :have_lgcrrp
\else
\echo step 37 method 11: src.lgcrrp_scheme is not copied yet (etl/refresh.sh); method 11 is skipped
\endif

\if :have_lgcrrp
-- the copied schemes, with their package's key and the photo positions the page gives (0 is none)
create table :b.lgcrrp_sch as
select s.scheme_id, s.unit_name, s.district_name, s.package_name, s.scheme_name, s.sector, s.sub_sector, s.work_type,
       s.contracted_amount_bdt, s.length_unit, s.scheme_length_m as stated_raw,
       -- the stated figure is a length only in a length unit (a count of meters or lights is not)
       case when etl.lgcrrp_unit_is_length(s.length_unit) is false then null else s.scheme_length_m end as scheme_length_m,
       s.drawn_m, s.geo_tags_correct, s.in_bangladesh_box,
       s.n_lines, s.n_markers, s.line_geom, s.marker_geom,
       k.town, k.year, k.kind, k.num, k.suf,
       (select st_collect(st_setsrid(st_point(x.lon, x.lat), 4326))
          from (values (s.photo_before_lon, s.photo_before_lat), (s.photo_during_lon, s.photo_during_lat),
                       (s.photo_final_lon, s.photo_final_lat)) x(lon, lat)
         where x.lon is not null and x.lat is not null and x.lon <> 0 and x.lat <> 0) as photos
  from :sx.lgcrrp_scheme s
 cross join lateral etl.lgcrrp_key(s.package_name) k
 where k.year is not null;
-- how far each photo position is from the drawing (lines and markers), nearest and farthest
alter table :b.lgcrrp_sch add column n_photo_pos int, add column photo_min_m int, add column photo_max_m int;
update :b.lgcrrp_sch s set n_photo_pos = coalesce(st_numgeometries(s.photos), 0), photo_min_m = d.lo, photo_max_m = d.hi
  from (select s2.scheme_id, round(min(x.m))::int as lo, round(max(x.m))::int as hi
          from :b.lgcrrp_sch s2
         cross join lateral st_dump(s2.photos) p
         cross join lateral (select least(st_distance(p.geom::geography, s2.line_geom::geography),
                                          st_distance(p.geom::geography, s2.marker_geom::geography)) as m) x
         where s2.line_geom is not null or s2.marker_geom is not null
         group by 1) d
 where d.scheme_id = s.scheme_id;
update :b.lgcrrp_sch set n_photo_pos = coalesce(st_numgeometries(photos), 0) where n_photo_pos is null;
create index on :b.lgcrrp_sch (town, year, kind, num, suf);

create table :b.lgcrrp_pkg as
select town, year, kind, num, suf, count(*) as n_schemes, sum(contracted_amount_bdt) as amount
  from :b.lgcrrp_sch group by 1, 2, 3, 4, 5;

-- DeshMap's records with a package number of the programme. (The cheap filter first: a prefix two
-- letters or fewer from LGCRRP keeps one of its letter pairs LG, GC, CR, RR, RP.)
create table :b.lgcrrp_rec as
select r.record_id, r.work_id, r.kind as record_kind, r.value_taka, r.package_no, r.procurement_nature as nature,
       coalesce(r.title_en, r.title_bn) as title, k.town, k.year, k.kind, k.num, k.suf
  from :pn.record r
 cross join lateral etl.lgcrrp_key(r.package_no) k
 where regexp_replace(upper(r.package_no), '[^A-Z]', '', 'g') ~ '(LG|GC|CR|RR|RP)'
   and not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
   and k.year is not null and etl.lgcrrp_prefix_ok(k.prefix);
create index on :b.lgcrrp_rec (town, year, kind, num, suf);
create index on :b.lgcrrp_rec (record_id);

-- package keys: copy (c_*) to DeshMap (d_*); exact, then kind missing, then town spelling
create table :b.lgcrrp_key_match as
with c as (select town, year, kind, num, suf, amount from :b.lgcrrp_pkg),
d as (select distinct town, year, kind, num, suf from :b.lgcrrp_rec),
a as (
  select c.town as c_town, c.kind as c_kind, c.year, c.num, c.suf, c.town as d_town, c.kind as d_kind, 'exact' as tier
    from c join d using (town, year, kind, num, suf)
),
b as (
  -- e-GP wrote no kind ("…/2023-24-04"): the copy's one package of that town, year and number
  select x.c_town, x.c_kind, x.year, x.num, x.suf, x.d_town, x.d_kind, 'kind_missing' as tier
    from (select c.town as c_town, c.kind as c_kind, d.year, d.num, d.suf, d.town as d_town, d.kind as d_kind,
                 count(*) over (partition by d.town, d.year, d.num, d.suf) as n
            from d join c on c.town = d.town and c.year = d.year and c.num = d.num and c.suf = d.suf
           where d.kind = '?'
             and not exists (select 1 from a where (a.d_town, a.year, a.d_kind, a.num, a.suf) = (d.town, d.year, d.kind, d.num, d.suf))
             and not exists (select 1 from a where (a.c_town, a.year, a.c_kind, a.num, a.suf) = (c.town, c.year, c.kind, c.num, c.suf))) x
   where x.n = 1
),
ab as (select * from a union all select * from b),
s as (
  -- the town spelt a letter or two apart: the one such e-GP key of that year, kind and number
  select x.c_town, x.c_kind, x.year, x.num, x.suf, x.d_town, x.d_kind, 'town_spelling' as tier
    from (select c.town as c_town, c.kind as c_kind, c.year, c.num, c.suf, d.town as d_town, d.kind as d_kind,
                 count(*) over (partition by c.town, c.year, c.kind, c.num, c.suf) as n
            from c join d on d.year = c.year and d.kind = c.kind and d.num = c.num and d.suf = c.suf
           where length(c.town) >= 5 and levenshtein(c.town, d.town) <= 2
             and not exists (select 1 from ab where (ab.c_town, ab.year, ab.c_kind, ab.num, ab.suf) = (c.town, c.year, c.kind, c.num, c.suf))
             and not exists (select 1 from ab where (ab.d_town, ab.year, ab.d_kind, ab.num, ab.suf) = (d.town, d.year, d.kind, d.num, d.suf))) x
   where x.n = 1
)
select m.*, k.amount from (select * from ab union all select * from s) m
  join c k on (k.town, k.year, k.kind, k.num, k.suf) = (m.c_town, m.year, m.c_kind, m.num, m.suf);
-- the amount check: the copied schemes' contracted amounts, added up, against the e-GP contracts of
-- the key (null: no contract value or no amount to compare); a town spelling stands only when it agrees
alter table :b.lgcrrp_key_match add column amount_agrees bool, add column strong bool;
update :b.lgcrrp_key_match m
   set amount_agrees = (select case when m.amount > 0 and count(r.value_taka) > 0
                                    then bool_or(abs(r.value_taka - m.amount) <= 0.01 * m.amount) end
                          from :b.lgcrrp_rec r
                         where (r.town, r.year, r.kind, r.num, r.suf) = (m.d_town, m.year, m.d_kind, m.num, m.suf)
                           and r.record_kind = 'contract');
update :b.lgcrrp_key_match set strong = tier in ('exact', 'kind_missing') or (tier = 'town_spelling' and amount_agrees is true);

-- each matched record with each scheme of its package (and how many schemes the package lists)
create table :b.lgcrrp_pair as
select r.record_id, r.work_id, s.scheme_id, m.tier, m.c_town || '/' || m.year || '/' || m.c_kind || m.num || m.suf as pkg_key,
       k.n_schemes
  from :b.lgcrrp_key_match m
  join :b.lgcrrp_rec r on (r.town, r.year, r.kind, r.num, r.suf) = (m.d_town, m.year, m.d_kind, m.num, m.suf)
  join :b.lgcrrp_sch s on (s.town, s.year, s.kind, s.num, s.suf) = (m.c_town, m.year, m.c_kind, m.num, m.suf)
  join :b.lgcrrp_pkg k on (k.town, k.year, k.kind, k.num, k.suf) = (m.c_town, m.year, m.c_kind, m.num, m.suf)
 where m.strong;
create index on :b.lgcrrp_pair (work_id);

-- the works: drawn already (a pin or a line from any of its records), the upazilas its records'
-- places name (union, pourashava, upazila or city corporation rows, not the office's territory),
-- how many copied packages its records match, a purchase
create table :b.lgcrrp_work as
with w as (select work_id, count(distinct pkg_key) as n_packages, min(record_id) as anchor_record_id from :b.lgcrrp_pair group by 1)
select w.work_id, w.n_packages, w.anchor_record_id,
       coalesce(bool_or(rp.precision <= 2), false) as drawn,
       coalesce(array_agg(distinct up.upazila_id order by up.upazila_id)
                  filter (where rp.precision between 3 and 4 and up.upazila_id is not null
                            and rp.evidence not in ('office_territory', 'office_territory_district')), '{}') as upazilas,
       (select bool_and(etl.is_purchase(x.nature, etl.work_type(x.title, x.nature), x.title))
          from :b.lgcrrp_rec x where x.work_id = w.work_id) as purchase
  from w
  join :pn.record r on r.work_id = w.work_id
  left join :b.record_place rp on rp.record_id = r.record_id
  left join :b.place_up up on up.place_id = rp.place_id
 group by w.work_id, w.n_packages, w.anchor_record_id;

-- every (work, scheme) pair with a drawing, judged
create table :b.lgcrrp_judged as
with p as (
  select work_id, scheme_id, min(tier) as tier, max(n_schemes) as n_schemes from :b.lgcrrp_pair group by 1, 2
)
select p.work_id, w.anchor_record_id, p.scheme_id, p.tier as match_tier, p.n_schemes, w.n_packages, w.drawn, w.purchase,
       w.upazilas, t.upazila_id, s.district_name, dn.name_en as upazila_district,
       etl.lgcrrp_district_agrees(s.district_name, dn.name_en) as district_ok,
       etl.lgcrrp_marker_not_site(s.sector, s.sub_sector, s.scheme_name) as marker_not_site,
       etl.lgcrrp_line_not_site(s.sector, s.sub_sector, s.scheme_name) as line_not_site,
       s.n_lines, s.n_markers, s.length_unit, s.stated_raw, etl.lgcrrp_unit_is_length(s.length_unit) as unit_is_length,
       s.scheme_length_m, s.drawn_m, s.geo_tags_correct, s.in_bangladesh_box,
       etl.lgcrrp_name_m(s.scheme_name) as name_m, etl.lgcrrp_name_wards(s.scheme_name) as name_wards,
       s.n_photo_pos, s.photo_min_m, s.photo_max_m,
       t.upazila_id is not null as all_inside,
       -- part 3 on the figure as stated, whatever its unit (a count unit makes it no length for the
       -- how and refuses a marker on its own, but never turns a length that differs into a pass)
       etl.lgcrrp_length_ok(s.n_lines, s.stated_raw, s.drawn_m) as length_ok,
       etl.lgcrrp_verdict(s.geo_tags_correct, s.in_bangladesh_box, cardinality(w.upazilas) > 0, t.upazila_id is not null,
                          etl.lgcrrp_length_ok(s.n_lines, s.stated_raw, s.drawn_m)) as verdict,
       etl.lgcrrp_photo_tier(s.photo_min_m) as photo_tier,
       case when s.n_lines > 0 then 2 else 1 end::smallint as precision,
       case when s.n_lines > 0 then st_multi(s.line_geom) when s.n_markers = 1 then st_geometryn(s.marker_geom, 1) end as geom
  from p
  join :b.lgcrrp_work w using (work_id)
  join :b.lgcrrp_sch s using (scheme_id)
  -- part 2: the upazila (of those the work's records name; nearly always one) that holds the whole
  -- drawing, every line and every marker; none when no one of them holds it all
  left join lateral (select u.place_id as upazila_id
                       from unnest(w.upazilas) x(place_id)
                       join :pn.place u on u.place_id = x.place_id and u.geom is not null
                      where (s.line_geom is null or st_covers(u.geom, s.line_geom))
                        and (s.marker_geom is null or st_covers(u.geom, s.marker_geom))
                      order by u.place_id limit 1) t on true
  left join :b.place_up tu on tu.place_id = t.upazila_id
  left join :pn.place dn on dn.place_id = tu.district_id
 where s.line_geom is not null or s.marker_geom is not null;

-- what the scheme's own name and parts say (since the first gate read): the name's length against
-- the drawing; the line's parts, as 300 m clusters (metres in UTM 46N, enough for a 300 m cut) and
-- as drawn pieces, and whether a photo position lies within 100 m of each; the work's texts against
-- the name's distinctive words
alter table :b.lgcrrp_judged add column name_length_ok bool, add column n_line_parts int, add column n_pieces int,
  add column max_part_gap_m int, add column photo_per_part_ok bool, add column n_name_words int, add column n_words_found int,
  add column title_complete bool, add column not_in_title bool;
-- (since the third read) chainages and a total that differ and neither agrees: refused as well
update :b.lgcrrp_judged j
   set name_length_ok = coalesce(etl.lgcrrp_name_length_ok(j.name_m, j.drawn_m), etl.lgcrrp_name_split_ok(s.scheme_name, j.drawn_m))
  from :b.lgcrrp_sch s where s.scheme_id = j.scheme_id and j.n_lines > 0;
create temp table lgcrrp_piece as
select j.work_id, j.scheme_id, d.path[1] as piece, d.geom,
       st_clusterdbscan(st_transform(d.geom, 32646), eps := 300, minpoints := 1) over (partition by j.work_id, j.scheme_id) as part
  from :b.lgcrrp_judged j join :b.lgcrrp_sch s using (scheme_id)
 cross join lateral st_dump(s.line_geom) d
 where j.n_lines > 0 and j.verdict = 'lgcrrp_scheme';
create temp table lgcrrp_part as
select p.work_id, p.scheme_id, p.part, st_collect(p.geom) as geom from lgcrrp_piece p group by 1, 2, 3;
update :b.lgcrrp_judged j
   set n_line_parts = x.n_parts, n_pieces = x.n_pieces, max_part_gap_m = x.gap, photo_per_part_ok = x.ok
  from (select j2.work_id, j2.scheme_id,
               (select count(*) from lgcrrp_part a where (a.work_id, a.scheme_id) = (j2.work_id, j2.scheme_id))::int as n_parts,
               (select count(*) from lgcrrp_piece a where (a.work_id, a.scheme_id) = (j2.work_id, j2.scheme_id))::int as n_pieces,
               (select round(max((select min(st_distance(a.geom::geography, b.geom::geography)) from lgcrrp_part b
                                   where (b.work_id, b.scheme_id) = (a.work_id, a.scheme_id) and b.part <> a.part)))::int
                  from lgcrrp_part a where (a.work_id, a.scheme_id) = (j2.work_id, j2.scheme_id)) as gap,
               -- parts more than 300 m apart: a photo by each part; a name naming two wards or more: a
               -- photo by each drawn piece (photos are pooled across a package's schemes, so one near
               -- photo places one piece only)
               coalesce((select bool_and(exists (select 1 from st_dump(s.photos) ph where st_dwithin(ph.geom::geography, a.geom::geography, 100)))
                           from lgcrrp_part a where (a.work_id, a.scheme_id) = (j2.work_id, j2.scheme_id)
                         having count(*) > 1), true)
               and (cardinality(j2.name_wards) < 2
                    or coalesce((select bool_and(exists (select 1 from st_dump(s.photos) ph where st_dwithin(ph.geom::geography, a.geom::geography, 100)))
                                   from lgcrrp_piece a where (a.work_id, a.scheme_id) = (j2.work_id, j2.scheme_id)), false)) as ok
          from :b.lgcrrp_judged j2 join :b.lgcrrp_sch s using (scheme_id)
         where j2.n_lines > 0 and j2.verdict = 'lgcrrp_scheme') x
 where (x.work_id, x.scheme_id) = (j.work_id, j.scheme_id);
-- the work's texts: all its records' English titles and descriptions, and those not cut at e-GP's
-- limits (titles stop at 500 letters, descriptions at 2,000: a text that long may have lost items)
create temp table lgcrrp_text as
select r.work_id, string_agg(coalesce(r.title_en, '') || ' ' || coalesce(r.description, ''), ' ') as txt,
       concat_ws(' ', string_agg(case when length(r.title_en) < 498 then r.title_en end, ' '),
                 string_agg(case when length(r.description) < 1990 then r.description end, ' ')) as complete_txt,
       array_remove(array_agg(case when length(r.title_en) < 498 then r.title_en end)
                    || array_agg(case when length(r.description) < 1990 then r.description end), null) as complete_texts
  from :pn.record r where r.work_id in (select work_id from :b.lgcrrp_judged where verdict = 'lgcrrp_scheme') group by 1;
update :b.lgcrrp_judged j
   set n_name_words = cardinality(w.words), n_words_found = etl.lgcrrp_words_found(w.words, t.txt),
       title_complete = etl.lgcrrp_text_lists_items(t.complete_txt, s.unit_name || ' ' || s.district_name)
  from :b.lgcrrp_sch s, lgcrrp_text t,
       lateral (select etl.lgcrrp_name_words(s.scheme_name, s.unit_name || ' ' || s.district_name) as words) w
 where s.scheme_id = j.scheme_id and t.work_id = j.work_id and j.verdict = 'lgcrrp_scheme';
update :b.lgcrrp_judged
   set not_in_title = etl.lgcrrp_not_in_title(n_name_words, n_words_found, title_complete)
 where verdict = 'lgcrrp_scheme';
-- since the second gate read: the pieces the name lists against the drawing's separate parts
-- (pieces that touch, within 2 m, are one part) and a photo by each part; the length the work's
-- own title item states for this scheme against the drawing
alter table :b.lgcrrp_judged add column name_pieces int, add column n_sep_parts int, add column photo_per_sep_ok bool,
  add column pieces_ok bool, add column title_item_m numeric, add column title_length_ok bool;
update :b.lgcrrp_judged j set name_pieces = etl.lgcrrp_name_pieces(s.scheme_name)
  from :b.lgcrrp_sch s where s.scheme_id = j.scheme_id and j.verdict = 'lgcrrp_scheme';
create temp table lgcrrp_sep as
select x.work_id, x.scheme_id, x.sep, st_collect(x.geom) as geom
  from (select p.work_id, p.scheme_id, p.geom,
               st_clusterdbscan(st_transform(p.geom, 32646), eps := 2, minpoints := 1) over (partition by p.work_id, p.scheme_id) as sep
          from lgcrrp_piece p) x
 group by 1, 2, 3;
-- each part its own photo (since the third read): every photo position counts for the one part it
-- lies nearest (within 100 m), so one photo at the joint of two roads places one of them only
create temp table lgcrrp_sep_photo as
select a.work_id, a.scheme_id,
       (select b.sep from lgcrrp_sep b
         where (b.work_id, b.scheme_id) = (a.work_id, a.scheme_id) and st_dwithin(ph.geom::geography, b.geom::geography, 100)
         order by st_distance(ph.geom::geography, b.geom::geography), b.sep limit 1) as sep
  from (select distinct work_id, scheme_id from lgcrrp_sep) a
  join :b.lgcrrp_sch s using (scheme_id)
 cross join lateral st_dump(s.photos) ph;
update :b.lgcrrp_judged j
   set n_sep_parts = x.n, photo_per_sep_ok = coalesce(y.n_placed, 0) = x.n, max_part_gap_m = x.gap
  from (select a.work_id, a.scheme_id, count(*)::int as n,
               -- the widest gap from a separate part to its nearest other part (empty: one part)
               round(max((select min(st_distance(a.geom::geography, b.geom::geography)) from lgcrrp_sep b
                           where (b.work_id, b.scheme_id) = (a.work_id, a.scheme_id) and b.sep <> a.sep)))::int as gap
          from lgcrrp_sep a group by 1, 2) x
  left join (select work_id, scheme_id, count(distinct sep)::int as n_placed from lgcrrp_sep_photo group by 1, 2) y
    using (work_id, scheme_id)
 where (x.work_id, x.scheme_id) = (j.work_id, j.scheme_id);
-- a name of two wards or more: each separate part its own photo as well (since the third read)
update :b.lgcrrp_judged set photo_per_part_ok = photo_per_part_ok and coalesce(photo_per_sep_ok, false)
 where n_lines > 0 and verdict = 'lgcrrp_scheme' and cardinality(name_wards) >= 2;
update :b.lgcrrp_judged set pieces_ok = etl.lgcrrp_pieces_ok(name_pieces, n_sep_parts, photo_per_sep_ok)
 where n_lines > 0 and verdict = 'lgcrrp_scheme';
update :b.lgcrrp_judged j
   set title_item_m = etl.lgcrrp_title_item_m(w.words, t.complete_texts, j.n_schemes = 1, etl.lgcrrp_work_word(s.scheme_name))
  from :b.lgcrrp_sch s, lgcrrp_text t,
       lateral (select etl.lgcrrp_name_words(s.scheme_name, s.unit_name || ' ' || s.district_name) as words) w
 where s.scheme_id = j.scheme_id and t.work_id = j.work_id and j.verdict = 'lgcrrp_scheme' and j.n_lines > 0;
update :b.lgcrrp_judged set title_length_ok = etl.lgcrrp_title_length_ok(name_pieces, title_item_m, drawn_m)
 where n_lines > 0 and verdict = 'lgcrrp_scheme';

-- since the third gate read: a line is drawn only on a length witness (the name's or the title
-- item's, never the stated one, which the site fills from the drawing); no sibling's length nearer
-- the drawing: the package's other schemes (their names' and stated lengths) and every item of the
-- work's complete texts; no more separate parts than pieces
alter table :b.lgcrrp_judged add column witness text, add column witness_m numeric, add column sibling_closest_m numeric,
  add column sibling_length_ok bool, add column separate_ok bool;
update :b.lgcrrp_judged
   set witness = etl.lgcrrp_witness(name_m, title_item_m, name_pieces),
       witness_m = etl.lgcrrp_witness_m(name_m, title_item_m, name_pieces, drawn_m),
       separate_ok = etl.lgcrrp_separate_ok(name_pieces, n_sep_parts)
 where n_lines > 0 and verdict = 'lgcrrp_scheme';
create temp table lgcrrp_sib_m as
select j.work_id, j.scheme_id, x.m
  from :b.lgcrrp_judged j join :b.lgcrrp_sch s using (scheme_id)
  join :b.lgcrrp_sch o on (o.town, o.year, o.kind, o.num, o.suf) = (s.town, s.year, s.kind, s.num, s.suf) and o.scheme_id <> s.scheme_id
 cross join lateral (values (etl.lgcrrp_name_m(o.scheme_name)), (o.scheme_length_m::numeric)) x(m)
 where j.n_lines > 0 and j.verdict = 'lgcrrp_scheme' and x.m > 0
union all
select j.work_id, j.scheme_id, etl.lgcrrp_text_m(i.item)
  from :b.lgcrrp_judged j join lgcrrp_text t using (work_id)
 cross join lateral unnest(t.complete_texts) c(txt)
 cross join lateral unnest(etl.lgcrrp_title_items(c.txt)) i(item)
 where j.n_lines > 0 and j.verdict = 'lgcrrp_scheme' and etl.lgcrrp_text_m(i.item) > 0;
update :b.lgcrrp_judged j
   set sibling_closest_m = (select x.m from lgcrrp_sib_m x where (x.work_id, x.scheme_id) = (j.work_id, j.scheme_id)
                             and abs(x.m - j.witness_m) > 0.01 * j.witness_m
                             order by abs(x.m - j.drawn_m), x.m limit 1)
 where n_lines > 0 and verdict = 'lgcrrp_scheme' and witness_m > 0;
update :b.lgcrrp_judged set sibling_length_ok = etl.lgcrrp_sibling_length_ok(witness_m, sibling_closest_m, drawn_m)
 where n_lines > 0 and verdict = 'lgcrrp_scheme';

-- what becomes of each: the three-part verdict first, then the rules every drawn place keeps
alter table :b.lgcrrp_judged add column status text, add column place_id text;
update :b.lgcrrp_judged j
   set status = case when j.verdict <> 'lgcrrp_scheme' then j.verdict
                     when not j.district_ok then 'lgcrrp_district_differs'
                     when j.n_packages > 1 then 'lgcrrp_records_differ'
                     when j.drawn then 'record_has_pin_or_line'
                     when j.purchase then 'purchase'
                     -- a line of repeated points has no length and is no line (one today)
                     when j.n_lines > 0 and (coalesce(j.drawn_m, 0) <= 0 or st_length(j.geom) = 0) then 'lgcrrp_line_empty'
                     when j.n_lines = 0 and j.n_markers > 1 then 'lgcrrp_several_markers'
                     when j.n_lines = 0 and j.marker_not_site then 'lgcrrp_marker_not_site'
                     -- a marker whose stated figure is a count (nos, each): several things, not one site
                     when j.n_lines = 0 and j.unit_is_length is false and j.stated_raw is not null then 'lgcrrp_marker_count_unit'
                     -- (docs/LOCATE.md rule 3: never a centroid; 30 m as the pin checks of 30_place.sql)
                     when j.n_lines = 0 and exists (select 1 from :b.place_centre c where st_dwithin(j.geom, c.c, 0.0003))
                       then 'point_on_place_centre'
                     -- (since the third read) a line for an item that is no site of its own
                     when j.n_lines > 0 and j.line_not_site then 'lgcrrp_line_not_site'
                     when j.n_lines > 0 and j.name_length_ok is false then 'lgcrrp_name_length_differs'
                     when j.n_lines > 0 and j.photo_per_part_ok is false then 'lgcrrp_scattered_parts'
                     when j.n_lines > 0 and j.pieces_ok is false then 'lgcrrp_pieces_not_drawn'
                     when j.n_lines > 0 and j.separate_ok is false then 'lgcrrp_separate_pieces'
                     when j.n_lines > 0 and j.title_length_ok is false then 'lgcrrp_title_length_differs'
                     when j.n_lines > 0 and j.witness is null then 'lgcrrp_no_length_witness'
                     when j.n_lines > 0 and j.sibling_length_ok is false then 'lgcrrp_sibling_length'
                     when j.not_in_title then 'lgcrrp_not_in_title'
                     else 'lgcrrp_scheme' end;
-- the place a row is listed under: a pin's union or pourashava in the work's upazila, else the upazila
update :b.lgcrrp_judged j
   set place_id = coalesce(case when j.precision = 1 then
                             (select x.place_id from :b.place_up x join :pn.place p using (place_id)
                               where x.upazila_id = j.upazila_id and x.tier in ('union', 'pourashava') and p.status = 'current'
                                 and p.geom is not null and st_contains(p.geom, j.geom)
                               order by x.tier = 'pourashava' desc, x.place_id limit 1) end, j.upazila_id)
 where j.status = 'lgcrrp_scheme';
create index on :b.lgcrrp_judged (work_id);

-- how many of the package's schemes this work draws (the rows below, whatever the gate): the how
-- says so when some are not drawn
alter table :b.lgcrrp_judged add column parts_drawn int;
update :b.lgcrrp_judged j set parts_drawn = d.n
  from (select work_id, count(*)::int as n from :b.lgcrrp_judged
         where status = 'lgcrrp_scheme'
           and coalesce((select threshold -> 'tiers' from app.loc_gate where method = 'lgcrrp_scheme'), '["A"]') ? photo_tier
         group by 1) d
 where d.work_id = j.work_id;

-- the rows, while the gate is on, for the photo tiers its threshold names; each matched record of
-- the work gets the row (step 40 keeps one per work and drawing: feature_id is the scheme)
insert into :b.record_place (record_id, precision, place_id, geom, evidence, confidence, source,
                             differs_from_office, office_district_id, method, feature_id, licence, role, how)
select r.record_id, j.precision, j.place_id, j.geom, 'lgcrrp_scheme', 'medium', 'lgcrrp_mis',
       up.district_id is distinct from od.office_district_id, od.office_district_id, 'lgcrrp_scheme', 'lgcrrp:' || j.scheme_id,
       'lgcrrp-mis', 'site',
       jsonb_strip_nulls(jsonb_build_object(
         'method', 'lgcrrp_scheme', 'scheme_id', j.scheme_id, 'scheme_name', etl.lgcrrp_name_shown(s.scheme_name), 'town', s.unit_name,
         'package_no', s.package_name, 'sector', s.sector, 'drawing', case when j.precision = 2 then 'line' else 'marker' end,
         'stated_m', round(j.scheme_length_m)::int, 'drawn_m', round(j.drawn_m)::int,
         'length', case when j.length_ok and j.unit_is_length is not false then 'agrees' else 'not_stated' end,
         'photo_tier', j.photo_tier, 'photo_m', j.photo_min_m, 'parts', j.n_schemes, 'parts_drawn', j.parts_drawn,
         'copied', '2026-12-25'))
  from :b.lgcrrp_judged j
  join :b.lgcrrp_pair r on r.work_id = j.work_id and r.scheme_id = j.scheme_id
  join :b.lgcrrp_sch s on s.scheme_id = j.scheme_id
  left join :b.place_up up on up.place_id = j.place_id
  left join lateral (select max(x.office_district_id) as office_district_id from :b.record_place x where x.record_id = r.record_id) od on true
 where j.status = 'lgcrrp_scheme'
   and coalesce((select threshold -> 'tiers' from app.loc_gate where method = 'lgcrrp_scheme'), '["A"]') ? j.photo_tier
   and coalesce((select enabled from app.loc_gate where method = 'lgcrrp_scheme'), false);
analyze :b.record_place;

\echo step 37 method 11, LGED urban schemes (rows added only while the gate is on; would-draw: status lgcrrp_scheme, photo tier in the threshold)
select tier, strong, count(*) as packages from :b.lgcrrp_key_match group by 1, 2 order by 1, 2;
select status, photo_tier, count(*) as drawings, count(distinct work_id) as works from :b.lgcrrp_judged group by 1, 2 order by 1, 2;
select count(*) as rows_added, count(distinct feature_id) as drawings from :b.record_place where method = 'lgcrrp_scheme';
\endif
