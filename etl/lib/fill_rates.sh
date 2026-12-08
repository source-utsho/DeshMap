#!/usr/bin/env bash
# Prints, for every table in schema src (or the ones named), each column with its type and the
# share of rows where it is filled (not NULL and, for text, not empty). Tab-separated:
# table, rows, column, type, filled rows, percent. Used to keep docs/SOURCE.md true.
#
#   etl/lib/fill_rates.sh [table …]

. "$(dirname "${BASH_SOURCE[0]}")/common.sh"

tables=("$@")
if (( ${#tables[@]} == 0 )); then
  mapfile -t tables < <(dm_value "select tablename from pg_tables where schemaname = 'src' and tablename <> 'load_log' order by 1")
fi

for t in "${tables[@]}"; do
  # One pass over the table: a count per column.
  query="$(dm_value "
    select 'select ' || string_agg(
             format('count(%s) as %I',
                    case when data_type = 'text' then format('nullif(btrim(%I), '''')', column_name)
                         else format('%I', column_name) end,
                    column_name), ', ' order by ordinal_position)
           || ', count(*) as \"__rows\" from src.' || quote_ident('$t')
    from information_schema.columns where table_schema = 'src' and table_name = '$t'")"
  dm_psql -At -F $'\t' -c "
    with c as (select to_jsonb(q) as j from ($query) q)
    select '$t', (j->>'__rows'), col.column_name,
           case when col.is_generated = 'ALWAYS' then col.data_type || ' (parsed)' else col.data_type end,
           (j->>col.column_name),
           case when (j->>'__rows')::bigint = 0 then '0'
                else to_char(100.0 * (j->>col.column_name)::bigint / (j->>'__rows')::bigint, 'FM990.0') end
    from c, information_schema.columns col
    where col.table_schema = 'src' and col.table_name = '$t'
    order by col.ordinal_position"
done
