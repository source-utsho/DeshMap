-- The agent-session path's rules in SQL (docs/LOCATE.md, method 7), run by build.sh right after
-- 00_rules.sql so that step 36 (stretch directions, L3) and step 37 (agent sites) can use them.
-- Each is the twin of a TypeScript function, kept equal by src/lib/loc/loc.int.test.ts:
--   etl.loc_prompt_version()          LOC_PROMPT_VERSION          src/lib/loc/prompt.ts
--   etl.loc_hash_basis(...)           hashBasis                   src/lib/loc/item.ts
--   etl.loc_decisions(table)          decide                      src/lib/loc/decide.ts
--   etl.loc_site_placements(table)    decideParts                 src/lib/loc/decide.ts
-- The candidates' table is a parameter (pub_next.loc_candidate in the build; a fixture table in the
-- tests). app.loc_answer is only read.

create or replace function etl.loc_prompt_version() returns text language sql immutable as $$ select 'dm-loc-3' $$;

-- One end of a road line in the hash: the class it joins, its union, its features sorted.
create or replace function etl.loc_end_basis(e jsonb) returns text language sql immutable as $$
  select concat(coalesce(e ->> 'joins', ''), chr(29), coalesce(e ->> 'union', ''), chr(29),
                coalesce((select string_agg((f ->> 'name') || chr(29) || (f ->> 'kind'), chr(30)
                                            order by ((f ->> 'name') || chr(29) || (f ->> 'kind')) collate "C")
                            from jsonb_array_elements(e -> 'features') f), ''))
$$;

-- The text whose md5 is an item's input_hash (item.ts hashBasis): the text fields shown, the phrase
-- and its kind, the record's places (sorted), the candidates (sorted by feature_id, each with kind,
-- village, ward, union, upazila and names), the gz snapshot (the candidate rules' version, never a
-- load date) and the sheet's version. Strings only.
create or replace function etl.loc_hash_basis(record_id text, part integer, p jsonb, version text default etl.loc_prompt_version())
returns text language sql immutable as $$
  select case p ->> 'task'
    when 'site' then concat_ws(chr(31), version, 'site', record_id, part::text, p ->> 'gz_snapshot',
      p -> 'work' ->> 'title_en', coalesce(p -> 'work' ->> 'title_bn', ''), coalesce(p -> 'work' ->> 'description', ''),
      coalesce((select string_agg(w, chr(30) order by o) from jsonb_array_elements_text(p -> 'work' -> 'location_words') with ordinality x (w, o)), ''),
      p -> 'phrase' ->> 'text', p -> 'phrase' ->> 'inst_type',
      coalesce((select string_agg(pl ->> 'place_id', chr(30) order by (pl ->> 'place_id') collate "C") from jsonb_array_elements(p -> 'places') pl), ''),
      coalesce((select string_agg(concat_ws(chr(29), c ->> 'feature_id', c ->> 'kind', coalesce(c ->> 'village', ''), coalesce(c ->> 'ward', ''),
                                            coalesce(c ->> 'union', ''), coalesce(c ->> 'upazila', ''),
                                            (select string_agg(n, chr(29) order by o) from jsonb_array_elements_text(c -> 'names') with ordinality y (n, o))),
                                  chr(30) order by (c ->> 'feature_id') collate "C")
                  from jsonb_array_elements(p -> 'candidates') c), ''))
    when 'stretch' then concat_ws(chr(31), version, 'stretch', record_id, part::text, p ->> 'gz_snapshot',
      p -> 'work' ->> 'title_en', coalesce(p -> 'work' ->> 'title_bn', ''), coalesce(p -> 'work' ->> 'description', ''),
      p -> 'road' ->> 'code', coalesce(p -> 'road' ->> 'name', ''), p -> 'chainage' ->> 'text',
      etl.loc_end_basis(p -> 'ends' -> 'start'), etl.loc_end_basis(p -> 'ends' -> 'end'))
  end
$$;

-- Sets input_hash on every row of a candidates table (step 36 calls it after filling the table).
create or replace function etl.loc_hash_candidates(cand regclass) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('alter table %s add column if not exists input_hash text', cand);
  execute format('update %s set input_hash = md5(etl.loc_hash_basis(record_id, part, payload))
                   where input_hash is distinct from md5(etl.loc_hash_basis(record_id, part, payload))', cand);
  get diagnostics n = row_count;
  return n;
end $$;

-- The decision of every item that has answers on its current hash (src/lib/loc/decide.ts `decide`):
-- accepted when two or more session labels all give the same feature or end; agreed_no_site when
-- they all give the same word; disagree; waiting (one label).
create or replace function etl.loc_decisions(cand regclass)
returns table (record_id text, task text, part integer, n_parts integer, input_hash text, status text,
               feature_id text, end_pick text, labels integer)
language plpgsql stable as $$
begin
  return query execute format($q$
    with a as (
      select a.record_id, a.task, c.part::int as part, c.n_parts::int as n_parts, a.input_hash, a.session_label,
             case when a.feature_id is not null then 'feature:' || a.feature_id
                  when a.task = 'stretch' and a.pick in ('end1', 'end2') then 'end:' || a.pick
                  when a.pick = 'coarser' then 'coarser:' || a.coarser_place_id
                  else 'word:' || a.pick end as outcome
        from app.loc_answer a
        join %s c on c.record_id = a.record_id and c.input_hash = a.input_hash and c.task = a.task
    ), g as (
      select a.record_id, a.task, a.part, a.n_parts, a.input_hash, count(distinct a.session_label)::int as labels,
             count(distinct a.outcome) as outcomes, min(a.outcome) as outcome
        from a group by 1, 2, 3, 4, 5
    )
    select g.record_id, g.task, g.part, g.n_parts, g.input_hash,
           case when g.labels < 2 then 'waiting' when g.outcomes > 1 then 'disagree'
                when g.outcome like 'feature:%%' or g.outcome like 'end:%%' then 'accepted' else 'agreed_no_site' end,
           case when g.labels >= 2 and g.outcomes = 1 and g.outcome like 'feature:%%' then substr(g.outcome, 9) end,
           case when g.labels >= 2 and g.outcomes = 1 and g.outcome like 'end:%%' then substr(g.outcome, 5) end,
           g.labels
      from g $q$, cand);
end $$;

-- Sites to place (decideParts): every part of the work accepted, each on its own feature.
create or replace function etl.loc_site_placements(cand regclass)
returns table (record_id text, part integer, n_parts integer, input_hash text, feature_id text, labels integer)
language sql stable as $$
  with d as (select * from etl.loc_decisions(cand) where task = 'site')
  select d.record_id, d.part, d.n_parts, d.input_hash, d.feature_id, d.labels
    from d
   where d.status = 'accepted'
     and (select count(*) from d d2 where d2.record_id = d.record_id and d2.status = 'accepted') = d.n_parts
     and (select count(distinct d2.feature_id) from d d2 where d2.record_id = d.record_id and d2.status = 'accepted') = d.n_parts
$$;

-- Road directions the readers agreed on (for L3's stretch cut in step 36, while agent_direction is
-- on): start_end +1 when chainage 0 is the line's start (the stored end1), -1 when it is its end.
create or replace function etl.loc_agent_directions(cand regclass)
returns table (record_id text, road_code text, start_end smallint, input_hash text)
language plpgsql stable as $$
begin
  return query execute format($q$
    select d.record_id, c.payload -> 'road' ->> 'code', (case d.end_pick when 'end1' then 1 else -1 end)::smallint, d.input_hash
      from etl.loc_decisions(%L) d
      join %s c on c.record_id = d.record_id and c.input_hash = d.input_hash and c.task = 'stretch'
     where d.task = 'stretch' and d.status = 'accepted' $q$, cand, cand);
end $$;
