#!/usr/bin/env bash
# Scores the location rules of docs/LOCATE.md on their hand-labelled fixtures. Run by build.sh after
# test_rules.sql; fails the build when a rule falls below its gate's bar, so a change that breaks a
# parser is caught before anything is built:
#   etl.typed_coords on fixtures/typed_gps_labels.tsv   (method 0, gate typed_coords): every pair read
#     exactly, none invented, the box test right on every title; pair precision >= 0.99
#   etl.site_phrase  on fixtures/site_phrase_labels.tsv (method 3, a guard, not its gate: the gates
#     gazetteer_a / _b are the back-test of scripts/loc-eval.ts): of the titles outside the road
#     work types that give exactly one institution, the share labelled "site" with that core and
#     kind >= 0.85; no road_landmark title gives one. The hold-out site_phrase_holdout.tsv is never
#     read here (SITE_PHRASE_SET=holdout scores it once, by hand, at the end of a change).
#   etl.is_purchase  on fixtures/purchase_labels.tsv    (method 2, gate purchase): purchase or site,
#     rows labelled "unsure" left out; accuracy >= 0.97 (all 470 rows: e-GP, local council works,
#     development projects), printed by group
# The figures it prints are the measurements recorded in app.loc_gate_eval (docs/LOCATE.md "Gates").
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# DM_DB: score the rules installed in another database (deshmap_test while a rule is being changed,
# so the live etl schema and its fingerprint stay as the live pub was built)
dm() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d "${DM_DB:-deshmap}" "$@"; }

SP_SET="${SITE_PHRASE_SET:-labels}"
[[ "$SP_SET" == labels || "$SP_SET" == holdout ]] || { echo "SITE_PHRASE_SET is labels or holdout" >&2; exit 2; }
dm -c "drop table if exists etl.typed_gps_fixture, etl.purchase_fixture, etl.site_phrase_fixture" \
   -c "create table etl.site_phrase_fixture (n int primary key, record_id text, work_type text, label text, inst_name text, inst_type text,
                                             core text, village text, union_name text, ward text, note text, title text)" \
   -c "create table etl.typed_gps_fixture (n int primary key, record_id text, work_type text, n_pairs int, lat text, lon text,
                                           in_bd text, form text, note text, title text)" \
   -c "create table etl.purchase_fixture (n int primary key, record_id text, nature text, work_type text, label text, note text, title text)"
grep -v '^#' "$HERE/fixtures/typed_gps_labels.tsv" \
  | dm -c "\\copy etl.typed_gps_fixture from stdin with (format csv, delimiter E'\\t', header true, quote E'\\x01')"
grep -v '^#' "$HERE/fixtures/purchase_labels.tsv" \
  | dm -c "\\copy etl.purchase_fixture from stdin with (format csv, delimiter E'\\t', header true, quote E'\\x01')"
grep -v '^#' "$HERE/fixtures/site_phrase_$SP_SET.tsv" \
  | dm -c "\\copy etl.site_phrase_fixture from stdin with (format csv, delimiter E'\\t', header true, quote E'\\x01')"

dm -v sp_set="$SP_SET" <<'SQL'
select set_config('dm.sp_set', :'sp_set', false) as site_phrase_set;
-- method 0 -----------------------------------------------------------------------------------------
create temp table gps_lab as
select f.n, x.i, round(x.la::numeric, 6) as lat, round(y.lo::numeric, 6) as lon
  from etl.typed_gps_fixture f,
       unnest(string_to_array(f.lat, ';')) with ordinality x(la, i)
  join lateral unnest(string_to_array(f.lon, ';')) with ordinality y(lo, j) on y.j = x.i
 where f.n_pairs > 0;
create temp table gps_got as
select f.n, c.seq, round(c.lat, 6) as lat, round(c.lon, 6) as lon, c.form, c.in_bd
  from etl.typed_gps_fixture f, etl.typed_coords(f.title) c;
create temp table gps_score as
select (select count(*) from gps_lab) as labelled,
       (select count(*) from gps_got) as read,
       (select count(*) from gps_got g where exists (select 1 from gps_lab l where (l.n, l.lat, l.lon) = (g.n, g.lat, g.lon))) as read_right,
       (select count(*) from etl.typed_gps_fixture f
         where (select bool_and(g.in_bd) from gps_got g where g.n = f.n) is distinct from (f.in_bd = 'yes' and f.n_pairs > 0)
           and not (f.n_pairs = 0 and not exists (select 1 from gps_got g where g.n = f.n))) as box_wrong;
\echo method 0, etl.typed_coords on fixtures/typed_gps_labels.tsv
select labelled as pairs_labelled, read as pairs_read, read_right,
       round(read_right::numeric / nullif(read, 0), 4) as precision,
       round(read_right::numeric / nullif(labelled, 0), 4) as recall, box_wrong as titles_box_wrong
  from gps_score;
select 'invented' as what, g.n, g.lat, g.lon, g.form from gps_got g
 where not exists (select 1 from gps_lab l where (l.n, l.lat, l.lon) = (g.n, g.lat, g.lon))
union all
select 'missed', l.n, l.lat, l.lon, null from gps_lab l
 where not exists (select 1 from gps_got g where (l.n, l.lat, l.lon) = (g.n, g.lat, g.lon))
order by 2;

-- method 2 -----------------------------------------------------------------------------------------
create temp table pur_scored as
select f.*, case when etl.is_purchase(f.nature, f.work_type, f.title) then 'purchase' else 'site' end as predicted
  from etl.purchase_fixture f where f.label in ('purchase', 'site');
\echo method 2, etl.is_purchase on fixtures/purchase_labels.tsv
select count(*) as read, count(*) filter (where predicted = label) as right,
       round(avg((predicted = label)::int), 4) as accuracy,
       count(*) filter (where n > 200 and n <= 400) as untuned, count(*) filter (where n > 200 and n <= 400 and predicted = label) as untuned_right,
       count(*) filter (where label = 'purchase') as labelled_purchase,
       count(*) filter (where predicted = 'purchase' and label = 'purchase') as purchase_right,
       count(*) filter (where predicted = 'purchase') as predicted_purchase
  from pur_scored;
-- by group: rows 1-200 tuned on; 201-300 and 301-400 current e-GP works never tuned on; 401-440
-- local council works (L-) and 441-470 development projects (G-), measured apart (independent
-- check of L1: the first fixture had 2 G- rows and no L- rows)
select case when n <= 200 then '1-200 tuned' when n <= 300 then '201-300 e-GP' when n <= 400 then '301-400 e-GP'
            when n <= 440 then '401-440 L-' else '441-470 G-' end as rows_,
       count(*) as read, count(*) filter (where predicted = label) as right,
       count(*) filter (where predicted = 'purchase') as called_purchase,
       count(*) filter (where predicted = 'purchase' and label <> 'purchase') as wrongly_called_purchase
  from pur_scored group by 1 order by 1;
select n, label, predicted, left(title, 100) as title from pur_scored where predicted <> label order by n;

-- method 3 -----------------------------------------------------------------------------------------
create temp table sp_scored as
select f.n, f.label, f.work_type, f.inst_type, f.core, left(f.title, 100) as title,
       f.work_type in ('road', 'bridge_culvert', 'irrigation_embankment') as road_work,
       (select case when count(*) = 0 then 0 when bool_and(p.all_items) then count(*) else -1 end
          from etl.site_phrase(f.title) p) as k,
       (select string_agg(p.inst_type || ':' || p.core, ' | ' order by p.seq) from etl.site_phrase(f.title) p) as got,
       exists (select 1 from etl.site_phrase(f.title) p
                where p.core_norm = public.dm_norm(f.core)
                  and (p.inst_type = f.inst_type or (p.inst_type, f.inst_type) in
                       (('school', 'school_secondary'), ('school', 'school_primary'), ('market', 'growth_centre'),
                        ('hospital', 'medical_college'), ('college', 'school_college')))) as right_one
  from etl.site_phrase_fixture f;
\echo method 3, etl.site_phrase on the site-phrase fixture (outside road work types)
select label, count(*) as titles, count(*) filter (where k = 1 and not road_work) as one_institution,
       count(*) filter (where k = 1 and not road_work and label = 'site' and right_one) as right_,
       count(*) filter (where (k > 1 or k = -1) and not road_work) as several_or_part, count(*) filter (where k = 0 or road_work) as none_
  from sp_scored group by 1 order by 1;
select count(*) filter (where k = 1 and not road_work) as one_institution,
       round(avg((label = 'site' and right_one)::int) filter (where k = 1 and not road_work), 4) as precision,
       round(count(*) filter (where k = 1 and not road_work and label = 'site' and right_one)::numeric
             / nullif(count(*) filter (where label = 'site' and not road_work), 0), 4) as recall
  from sp_scored;
select n, label, inst_type, core, got, title from sp_scored
 where k = 1 and not road_work and not (label = 'site' and right_one) order by n;

do $$
declare g record; acc numeric; sp numeric; lm int;
begin
  select * into g from gps_score;
  if g.read = 0 or g.read_right::numeric / g.read < 0.99 or g.box_wrong > 0 then
    raise exception 'typed_coords: % of % pairs read right (bar 0.99), % titles with the box test wrong', g.read_right, g.read, g.box_wrong;
  end if;
  select avg((predicted = label)::int) into acc from pur_scored;
  if acc < 0.97 then raise exception 'is_purchase accuracy % is below 0.97', round(acc, 4); end if;
  select avg((label = 'site' and right_one)::int) filter (where k = 1 and not road_work),
         count(*) filter (where k = 1 and not road_work and label = 'road_landmark')
    into sp, lm from sp_scored;
  if (select count(*) from etl.site_phrase_fixture) > 0 and current_setting('dm.sp_set', true) is distinct from 'holdout'
     and (sp < 0.85 or lm > 0) then
    raise exception 'site_phrase: single-institution precision % (bar 0.85), % road landmarks read as a site', round(sp, 4), lm;
  end if;
end $$;
SQL
