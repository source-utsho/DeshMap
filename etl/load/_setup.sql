-- Run at the start of every refresh. Idempotent: schema src, the parsing functions the typed
-- tables use in generated columns, and the load log (never dropped by a refresh).

create schema if not exists src;

-- e-GP prints dates as text ("26-Nov-2026 13:00", "26-Nov-2026", sometimes "26/11/2026").
-- Same results as the warehouse's public.egp_text_timestamp, so DeshMap's parsed dates equal
-- the warehouse's *_dated views. Returns NULL for anything that is not a real date. The result
-- is Dhaka wall-clock time (timestamp without time zone), as printed.
-- Written without capture groups: regexp_match with groups costs about 70 microseconds a call
-- here, which made the load of the award pages take minutes; a plain match plus split_part
-- costs about 2.
create or replace function src.egp_text_timestamp(t text)
returns timestamp without time zone
language plpgsql immutable parallel safe
as $function$
declare
  s    text := btrim(t);
  sep  text;
  rest text;
  pos  int;
  y int; mo int; d int; hh int := 0; mi int := 0;
begin
  if s is null then return null; end if;
  if s ~ '^\d{1,2}-[A-Za-z]{3}-\d{4}(?: \d{1,2}:\d{2})?$' then
    sep := '-';
    pos := strpos('janfebmaraprmayjunjulaugsepoctnovdec', lower(split_part(s, '-', 2)));
    if pos = 0 or (pos - 1) % 3 <> 0 then return null; end if;
    mo := (pos - 1) / 3 + 1;
  elsif s ~ '^\d{1,2}/\d{1,2}/\d{4}(?: \d{1,2}:\d{2})?$' then
    sep := '/';
    mo := split_part(s, '/', 2)::int;
  else
    return null;
  end if;
  d := split_part(s, sep, 1)::int;
  rest := split_part(s, sep, 3);          -- "2026" or "2026 13:00"
  y := left(rest, 4)::int;
  if length(rest) > 4 then
    hh := split_part(substr(rest, 6), ':', 1)::int;
    mi := split_part(rest, ':', 2)::int;
  end if;
  if mo not between 1 and 12 or y not between 1900 and 2100 or hh > 23 or mi > 59 then
    return null;
  end if;
  if d < 1 or d > extract(day from make_date(y, mo, 1) + interval '1 month - 1 day') then
    return null;
  end if;
  return make_timestamp(y, mo, d, hh, mi, 0);
end $function$;

create or replace function src.egp_text_date(t text)
returns date
language sql immutable parallel safe
as $function$ select src.egp_text_timestamp(t)::date $function$;

-- Money typed as text ("600000", "1,200.50"); NULL when it is not a plain number.
create or replace function src.text_number(t text)
returns numeric
language sql immutable parallel safe
as $function$
  select case when replace(btrim(t), ',', '') ~ '^\d{1,15}(\.\d{1,6})?$'
              then replace(btrim(t), ',', '')::numeric end
$function$;

-- Union / upazila portals print dates with Bangla digits, day first ("৩০-০৬-২০১১ ০৬:০০ am").
-- NULL when not a real date; years outside 1990-2100 are the portal's empty-field filler
-- ("০১-০১-১৯০১") and also give NULL.
create or replace function src.bn_text_date(t text)
returns date
language plpgsql immutable parallel safe
as $function$
declare
  -- Bangla digits to ASCII, and the three separators seen ( - / . ) to one
  s text := translate(btrim(t), '০১২৩৪৫৬৭৮৯/.', '0123456789--');
  y int; mo int; d int;
begin
  if s is null or s !~ '^[0-9]{1,2}-[0-9]{1,2}-[0-9]{4}(?:[^0-9]|$)' then return null; end if;
  d := split_part(s, '-', 1)::int;
  mo := split_part(s, '-', 2)::int;
  y := left(split_part(s, '-', 3), 4)::int;
  if mo not between 1 and 12 or y not between 1990 and 2100 then return null; end if;
  if d < 1 or d > extract(day from make_date(y, mo, 1) + interval '1 month - 1 day') then
    return null;
  end if;
  return make_date(y, mo, d);
end $function$;

create table if not exists src.load_log (
  run_id         text        not null,  -- e.g. full-20261209T071000 (Asia/Dhaka)
  mode           text        not null,  -- 'full' or 'tenders'
  object         text        not null,  -- src table name
  started_at     timestamptz not null,
  finished_at    timestamptz not null,
  rows_exported  bigint,                -- records in the export file
  rows_loaded    bigint,                -- rows in the loaded table (full) or rows upserted (tenders)
  rows_total     bigint,                -- rows in src.<object> after the run
  export_seconds numeric(10,1),
  load_seconds   numeric(10,1),
  export_bytes   bigint,                -- size of the csv.gz
  high_water     timestamptz,           -- newest source timestamp in src.<object> after the run
  status         text        not null,  -- 'ok'; a failed run writes no rows for objects not swapped in
  note           text,
  primary key (run_id, object)
);
comment on table src.load_log is
  'One row per source object per refresh run (etl/refresh.sh). Kept across refreshes.';
