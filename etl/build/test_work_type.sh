#!/usr/bin/env bash
# Scores the work-type classifier (etl.work_type, 00_rules.sql) on the hand-labelled titles in
# fixtures/work_type_labels.tsv: precision and recall per type. Run by build.sh; fails the build
# when overall accuracy drops below WORK_TYPE_MIN_ACCURACY (default 0.85) or the precision of any
# type with 10+ predictions drops below 0.75, so a rule change that breaks the classifier is caught.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIN="${WORK_TYPE_MIN_ACCURACY:-0.85}"
FIXTURE="${1:-$HERE/fixtures/work_type_labels.tsv}"   # or fixtures/work_type_holdout.tsv
dm() { docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -P pager=off -U deshmap -d deshmap "$@"; }

dm -c "drop table if exists etl.work_type_fixture" \
   -c "create table etl.work_type_fixture (n int primary key, kind text, nature text, label text, title text)"
grep -v '^#' "$FIXTURE" \
  | dm -c "\\copy etl.work_type_fixture from stdin with (format csv, delimiter E'\\t', header true, quote E'\\x01')"

dm -v min="$MIN" <<'SQL'
select set_config('wt.min', :'min', false) \gset
create temp table scored as
select f.*, etl.work_type(f.title, f.nature) as predicted from etl.work_type_fixture f;
\echo work type classifier on the labelled titles
select t as work_type,
       count(*) filter (where predicted = t) as predicted,
       count(*) filter (where predicted = t and label = t) as correct,
       round(count(*) filter (where predicted = t and label = t)::numeric / nullif(count(*) filter (where predicted = t), 0), 2) as precision,
       count(*) filter (where label = t) as labelled,
       round(count(*) filter (where predicted = t and label = t)::numeric / nullif(count(*) filter (where label = t), 0), 2) as recall
  from scored, unnest(array['road','bridge_culvert','building_education','building_health','building_other',
       'water_sanitation','irrigation_embankment','electricity','market_ghat','religious_community',
       'vehicles_equipment','medical_supplies','it_office_supplies','food_relief','repair_maintenance',
       'consultancy_services','other']) t
 group by t order by labelled desc;
select count(*) as titles, count(*) filter (where predicted = label) as correct,
       round(avg((predicted = label)::int), 3) as accuracy,
       round(avg((predicted = label)::int) filter (where predicted <> 'other'), 3) as precision_when_not_other
  from scored;
\echo wrong:
select n, kind, label, predicted, left(title, 90) as title from scored where predicted <> label order by n;
do $$
declare acc numeric; worst text;
begin
  select avg((predicted = label)::int) into acc from scored;
  if acc < current_setting('wt.min')::numeric then
    raise exception 'work-type accuracy % is below %', round(acc, 3), current_setting('wt.min');
  end if;
  select string_agg(predicted, ', ') into worst from (
    select predicted from scored group by predicted
    having count(*) >= 10 and avg((predicted = label)::int) < 0.75) x;
  if worst is not null then raise exception 'work-type precision below 0.75 for: %', worst; end if;
end $$;
SQL
