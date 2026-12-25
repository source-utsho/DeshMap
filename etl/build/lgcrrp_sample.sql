-- The gate's read for method 11, LGED's urban schemes (docs/LOCATE.md "Method 11 — LGED urban
-- schemes", gate lgcrrp_scheme): a seeded sample of the (work, scheme) pairs step 37_lgcrrp would
-- draw (status lgcrrp_scheme, a photo tier the gate's threshold names), with what a reader needs to
-- judge "this drawing is the site of this work" and nothing that places it: no coordinate leaves
-- the database, only names, lengths and distances in metres. Kept as :b.:tbl, so the read and its
-- recording (etl/build/loc_gate_eval.sh lgcrrp_scheme hand_read_<n> <n> <hits> "…") rest on one
-- fixed list. Run after a build has swapped (the work's words come from :pn, by the anchor record,
-- which is stable; the build's work ids are not).
--
--   docker exec -i deshmap-pg psql -X -U deshmap -d deshmap -v n=200 < etl/build/lgcrrp_sample.sql
--
-- Variables: b (bld), pn (pub), gzs (gz), n (200), seed (the default below; a fresh read takes a new
-- seed), tbl (lgcrrp_sample; the later reads' lgcrrp_sample2, lgcrrp_sample3), exclude (optional:
-- a table, or a parenthesised query, of (anchor_record_id, scheme_id) pairs already read, left out).
--
-- The first read (seed lg1-lgcrrp-read-20261225, 25 Dec 2026): 188 of 200, failed. The second
-- (190 of 200, failed):
--   -v seed=lg1-lgcrrp-read2-20261225 -v tbl=lgcrrp_sample2 -v exclude=bld.lgcrrp_sample
-- The third, out of both (184 of 200, failed):
--   -v seed=lg1-lgcrrp-read3-20261225 -v tbl=lgcrrp_sample3
--   -v exclude='(select anchor_record_id, scheme_id from bld.lgcrrp_sample union all select anchor_record_id, scheme_id from bld.lgcrrp_sample2)'
-- The fourth and last, 400 pairs out of all three (bar 380 of 400; docs/LOCATE.md):
--   -v n=400 -v seed=lg1-lgcrrp-read4-20261225 -v tbl=lgcrrp_sample4
--   -v exclude='(select anchor_record_id, scheme_id from bld.lgcrrp_sample union all select anchor_record_id, scheme_id from bld.lgcrrp_sample2 union all select anchor_record_id, scheme_id from bld.lgcrrp_sample3)'

\set ON_ERROR_STOP on
\if :{?b}
\else
\set b bld
\endif
\if :{?pn}
\else
\set pn pub
\endif
\if :{?gzs}
\else
\set gzs gz
\endif
\if :{?n}
\else
\set n 200
\endif
\if :{?seed}
\else
\set seed lg1-lgcrrp-read-20261225
\endif
\if :{?tbl}
\else
\set tbl lgcrrp_sample
\endif
\if :{?exclude}
\set excl 'and not exists (select 1 from ' :exclude ' x where x.anchor_record_id = j.anchor_record_id and x.scheme_id = j.scheme_id)'
\else
\set excl ''
\endif

drop table if exists :b.:tbl;
create table :b.:tbl as
with g as (
  select coalesce((select threshold -> 'tiers' from app.loc_gate where method = 'lgcrrp_scheme'), '["A"]') as tiers
), p as (
  select j.*, row_number() over (order by md5(:'seed' || ':' || j.anchor_record_id || ':' || j.scheme_id)) as pair_no
    from :b.lgcrrp_judged j, g
   where j.status = 'lgcrrp_scheme' and g.tiers ? j.photo_tier :excl
)
select p.pair_no, p.anchor_record_id, p.scheme_id,
       -- the work, as DeshMap shows it
       coalesce(w.title_en, w.title_bn) as work_title, o.name as office, w.value_taka, r.package_no as work_package_no,
       u.name_en as upazila,
       -- the scheme, as the town's engineer entered it
       s.scheme_name, s.unit_name as town, s.district_name, s.package_name as scheme_package_no, s.sector, s.sub_sector,
       s.work_type, case when p.precision = 2 then 'line' else 'marker' end as drawing,
       p.length_unit, round(p.scheme_length_m)::int as stated_m, round(p.drawn_m)::int as drawn_m,
       round((p.drawn_m / nullif(p.scheme_length_m, 0))::numeric, 2) as length_ratio,
       -- what the scheme's own name says against the drawing (since the first read): the length it
       -- states, the line's parts 300 m apart or more, (since the fourth) the widest gap between its
       -- separate parts (pieces that touch, within 2 m, are one; empty: one part), whether a photo
       -- lies by each part, the share of its distinctive words found in the work's texts, and
       -- whether the work has a complete text that lists its items
       round(p.name_m)::int as name_m, p.n_line_parts, p.max_part_gap_m, p.photo_per_part_ok,
       round(p.n_words_found::numeric / nullif(p.n_name_words, 0), 2) as title_agreement, p.title_complete,
       -- (since the second read) the pieces the name lists, the drawing's separate parts and a photo
       -- by each, and the length the work's own title item states for the scheme (empty: none)
       p.name_pieces, p.n_sep_parts, p.photo_per_sep_ok, round(p.title_item_m)::int as title_item_m,
       -- (since the fourth read) the length witness (name, title or both), the witness length
       -- nearest the drawn one, and the sibling length (the package's other schemes, the items of
       -- the work's texts) nearest the drawn one
       p.witness, round(p.witness_m)::int as witness_m, round(p.sibling_closest_m)::int as sibling_closest_m,
       -- how far the drawing's farthest point lies outside its town's pourashava or city corporation
       -- (0: inside; null: no polygon of that name in the upazila)
       tw.outside_m as outside_town_m,
       -- the three parts (all passed, or the pair would not be here) and the photo signal
       p.geo_tags_correct as marked_correct, p.all_inside as inside_upazila,
       case when p.length_ok then 'agrees' else 'not stated' end as length_check,
       p.n_photo_pos, p.photo_min_m, p.photo_max_m, p.photo_tier, p.match_tier,
       -- the package: how many schemes the programme lists for it, how many this work would draw
       p.n_schemes as package_schemes, p.parts_drawn as package_schemes_drawn,
       -- what lies near the drawing on DeshMap's other maps (DeshMap holds no OpenStreetMap road
       -- lines: the nearest LGED road line within 500 m; the nearest named gazetteer place of any
       -- kind within 1 km; the nearest village or settlement within 3 km; the union or pourashava
       -- that holds the drawing's first point, by name)
       rd.name as near_lged_road, rd.m as near_lged_road_m,
       ft.name as near_place, ft.kind as near_place_kind, ft.m as near_place_m,
       vl.name as near_village, vl.m as near_village_m,
       un.name_en as in_union,
       -- the reader fills these: yes (the drawing is this work's site), no, unclear (counted as no)
       null::text as reader_answer, null::text as reader_note
  from p
  join :b.lgcrrp_sch s using (scheme_id)
  left join :pn.record r on r.record_id = p.anchor_record_id
  left join :pn.work w on w.work_id = r.work_id
  left join :pn.office o on o.office_id = w.office_id
  left join :pn.place u on u.place_id = p.upazila_id
  left join lateral (select x.name, round(st_distance(x.geom::geography, p.geom::geography))::int as m
                       from :pn.road x where x.name is not null and st_dwithin(x.geom, p.geom, 0.005)
                      order by x.geom <-> p.geom limit 1) rd on true
  left join lateral (select coalesce(f.name_en, f.name_bn) as name, f.kind, round(st_distance(f.pt::geography, p.geom::geography))::int as m
                       from :gzs.feature f where coalesce(f.name_en, f.name_bn) is not null and st_dwithin(f.pt, p.geom, 0.01)
                      order by f.pt <-> p.geom limit 1) ft on true
  left join lateral (select coalesce(f.name_en, f.name_bn) as name, round(st_distance(f.pt::geography, p.geom::geography))::int as m
                       from :gzs.feature f where f.kind in ('village', 'settlement') and coalesce(f.name_en, f.name_bn) is not null
                        and st_dwithin(f.pt, p.geom, 0.03)
                      order by f.pt <-> p.geom limit 1) vl on true
  left join lateral (select x.name_en from :pn.place x
                      where x.tier in ('union', 'pourashava') and x.status = 'current' and x.geom is not null
                        and st_contains(x.geom, coalesce(st_startpoint(st_geometryn(p.geom, 1)), p.geom))
                      order by x.tier = 'pourashava' desc limit 1) un on true
  left join lateral (select round(max(st_distance(d.geom::geography, t.geom::geography)))::int as outside_m
                       from (select x.geom from :pn.place x
                              where x.status = 'current' and x.geom is not null
                                and ((x.tier = 'city_corporation' and x.place_id = p.upazila_id)
                                     or (x.tier = 'pourashava' and x.place_id in (select y.place_id from :b.place_up y where y.upazila_id = p.upazila_id)))
                                and levenshtein(upper(regexp_replace(regexp_replace(x.name_en, '\s*(paurashava|pourashava|city\s+corporation)\s*$', '', 'i'),
                                                                     '[^A-Za-z]', '', 'g')), s.town) <= 3
                              order by x.tier = 'city_corporation' desc limit 1) t
                      cross join lateral st_dumppoints(p.geom) d) tw on true
 where p.pair_no <= :n
 order by p.pair_no;

select pair_no, anchor_record_id, scheme_id, work_title, office, value_taka, upazila, scheme_name, town, sector, drawing,
       stated_m, drawn_m, name_m, length_check, n_photo_pos, photo_min_m, photo_tier, n_line_parts, photo_per_part_ok,
       title_agreement, title_complete, name_pieces, n_sep_parts, max_part_gap_m, title_item_m, witness, witness_m,
       sibling_closest_m, outside_town_m, near_lged_road, near_lged_road_m,
       near_place, near_place_kind, near_place_m, near_village, near_village_m, in_union, package_schemes, package_schemes_drawn
  from :b.:tbl order by pair_no;
