-- Rules shared by the nightly build and the hourly tender update: fiscal year, stable ids, title
-- cleaning, the work-stage rule, the overdue rule, indicator thresholds, the work-type classifier
-- and the plain headline. They live in schema etl (not pub), so the hourly run can use them on the
-- live pub and the swap never drops them. Every function is pure (immutable, no table access) and
-- is tested in etl/build/test_rules.sql, which the build runs right after this file.

create schema if not exists etl;

-- ------------------------------------------------------------------------------------------
-- fiscal year (July-June), as '2026-27'

create or replace function etl.fy(d date) returns text
language sql immutable parallel safe as $$
  select case when d is null then null
    else (extract(year from d)::int - (extract(month from d) < 7)::int)::text || '-' ||
         lpad(((extract(year from d)::int - (extract(month from d) < 7)::int + 1) % 100)::text, 2, '0') end
$$;

-- '2025-2026' (plan pages) -> '2025-26'
create or replace function etl.fy_text(t text) returns text
language sql immutable parallel safe as $$
  select case when t ~ '^\d{4}-\d{4}$' and right(t, 4)::int = left(t, 4)::int + 1
              then left(t, 4) || '-' || right(t, 2) end
$$;

-- Stable positive id from a text key, below 2^52 so JavaScript numbers hold it exactly.
create or replace function etl.stable_id(k text) returns bigint
language sql immutable parallel safe as $$
  select ('x' || substr(md5(k), 1, 13))::bit(52)::bigint
$$;

-- Name key for offices: lower case, letters and digits only, words kept apart by one space.
create or replace function etl.name_key(t text) returns text
language sql immutable parallel safe as $$
  select nullif(btrim(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9ঀ-৿]+', ' ', 'g')), '')
$$;

-- small helpers shared by the record build (20) and the hourly tender update (tenders.sql)
create or replace function etl.nature(t text) returns text language sql immutable parallel safe as $$
  select case when t ilike 'works%' then 'works' when t ilike 'goods%' then 'goods'
              when t ilike '%service%' then 'services' end $$;
create or replace function etl.dhaka(t timestamp) returns timestamptz language sql immutable parallel safe as $$
  select t at time zone 'Asia/Dhaka' $$;
create or replace function etl.blank(t text) returns text language sql immutable parallel safe as $$
  select nullif(btrim(t), '') $$;
-- Office identity: organisation + office name (ministry names differ between e-GP lists, e.g.
-- "Local Government Division" vs "Ministry of Local Government, …", so they are not in the key).
create or replace function etl.office_id(organization text, office_name text) returns bigint
language sql immutable parallel safe as $$
  select case when etl.name_key(office_name) is not null
              then etl.stable_id('office:' || coalesce(etl.name_key(organization), '') || '|' || etl.name_key(office_name)) end $$;

-- A tender with neither a plan nor an award names no office (the e-GP notice prints no office
-- name). Its own record still says who it is: its annual procurement plan (app_id), its official
-- address, its procuring-entity code, the inviting official's post and the office's city and
-- thana. When the other tenders (and plan packages) that share one of these keys and do name an
-- office name exactly one, that is its office. Keys in order of how often they were right when
-- each named tender was left out and predicted from the rest (live pub, 23 Dec 2026):
--   same_annual_plan              app_id (an APP is one office's plan)    198,839 of 198,841
--   same_official_address         organisation + official address        180,746 of 180,825
--   same_procuring_entity_code    organisation + code
--   same_address_and_designation  organisation + address + official's post 192,771 of 192,819
--   same_designation_and_place    organisation + post + city + thana       145,282 of 145,414
-- Never from a district alone. Only names a record printed itself are used (not names this rule
-- gave), so a name is never passed on twice. detail.office_name_from says which key. Used by the
-- nightly build (20_record.sql, on pub_next.record) and the hourly update (tenders.sql, on
-- pub.record for the new tenders only: only_ids). Returns the number of tenders given an office.
create or replace function etl.fill_tender_office(tbl regclass, only_ids text[] default null) returns bigint
language plpgsql as $f$
declare n bigint;
begin
  execute format($q$
    update %1$s r
       set office_name = x.office_name, office_id = etl.office_id(r.organization, x.office_name),
           detail = coalesce(r.detail, '{}'::jsonb) || jsonb_build_object('office_name_from', x.basis)
      from (
        with k as (
          select record_id, etl.name_key(organization) as org, etl.name_key(office_address) as addr,
                 etl.name_key(detail ->> 'procuring_entity_code') as code, etl.blank(detail ->> 'app_id') as app,
                 etl.name_key(official_designation) as des, etl.name_key(detail ->> 'office_city') as city,
                 etl.name_key(detail ->> 'office_thana') as thana, office_name,
                 coalesce(detail ? 'office_name_from', false) as given
            from %1$s where kind = 'tender'
        ), want as (
          select * from k where office_name is null and ($1 is null or record_id = any ($1))
        ), named as (
          select * from k where office_name is not null and not given
        ), by_app as (
          select app, min(office_name) as office_name
            from (select app, office_name from named where app in (select app from want)
                  union all
                  select p.app_id, p.pe_office from src.egp_app_plan_line p
                   where p.pe_office is not null and p.app_id in (select app from want)) u
           group by app having count(distinct etl.name_key(office_name)) = 1
        ), by_addr as (
          select org, addr, min(office_name) as office_name from named
           where (org, addr) in (select org, addr from want)
           group by org, addr having count(distinct etl.name_key(office_name)) = 1
        ), by_code as (
          select org, code, min(office_name) as office_name from named
           where (org, code) in (select org, code from want)
           group by org, code having count(distinct etl.name_key(office_name)) = 1
        ), by_addr_des as (
          select org, addr, des, min(office_name) as office_name from named
           where (org, addr, des) in (select org, addr, des from want)
           group by org, addr, des having count(distinct etl.name_key(office_name)) = 1
        ), by_des_place as (
          select org, des, city, thana, min(office_name) as office_name from named
           where (org, des, city, thana) in (select org, des, city, thana from want)
           group by org, des, city, thana having count(distinct etl.name_key(office_name)) = 1
        )
        select w.record_id,
               coalesce(a.office_name, ad.office_name, c.office_name, d.office_name, p.office_name) as office_name,
               case when a.office_name is not null then 'same_annual_plan'
                    when ad.office_name is not null then 'same_official_address'
                    when c.office_name is not null then 'same_procuring_entity_code'
                    when d.office_name is not null then 'same_address_and_designation'
                    else 'same_designation_and_place' end as basis
          from want w
          left join by_app a using (app)
          left join by_addr ad using (org, addr)
          left join by_code c using (org, code)
          left join by_addr_des d using (org, addr, des)
          left join by_des_place p using (org, des, city, thana)
         where coalesce(a.office_name, ad.office_name, c.office_name, d.office_name, p.office_name) is not null
      ) x
     where x.record_id = r.record_id $q$, tbl) using only_ids;
  get diagnostics n = row_count;
  return n;
end $f$;

-- e-GP titles carry clerical noise: a leading "ID : 194610" / "Memo-37.07… Dt: 26.02.19" /
-- "Date-26.12.2024", a trailing closing date "08-Oct-2023 14:00" or "APP-194861".
-- Also (independent check, 9 Dec 2026): a leading package-number token ("Oil/4thQ/ 2025-2026",
-- "No:35.01.0000.157…", "& Package No. CAFDRIRP/W-35") left over where the source cut the package
-- number off badly; mojibake (UTF-8 read as Windows-1252 with the lost bytes turned into '?':
-- "Lama â?? Suwalac", "noâ??s", "liftsÃ¢??comprising"), whose original character cannot be
-- known, becomes a dash between words, an apostrophe before a letter, else a space; Bangla text
-- garbled the same way ("Ã Â¦Â¦Ã Â¦Â¿…") cannot be read at all and the title is dropped; a title with
-- no letter ("77777777777777777", "1") is no title.
-- A title that starts with its own package number ("SHED-6821/G-14:MANUFACTURING …",
-- "CHP/OWN/2018/071 Construction …"): the number is cut off (spaces inside it ignored).
create or replace function etl.strip_package(t text, pkg text) returns text
language sql immutable parallel safe as $$
  select case
    when etl.blank(pkg) is null or t is null then t
    else regexp_replace(t,
           '^\s*' || regexp_replace(regexp_replace(regexp_replace(pkg, '\s+', '', 'g'), '([^A-Za-z0-9])', '\\\1', 'g'),
                                    '(\\?.)', '\1\s*', 'g') || '[\s:;,.\-]+(?=\S)', '', 'i')
  end
$$;

create or replace function etl.fix_mojibake(t text) returns text
language sql immutable parallel safe as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
         regexp_replace(regexp_replace(regexp_replace(t,
    'Â([°±©®§])', '\1', 'g'),                                                   -- Â° -> °
    '(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)*(�|ï¿½)', '', 'g'),                                  -- a closing quote
    '(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)+(s\M)', '''\3', 'g'),                                -- no's, Commissioner's
    '([0-9])(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)+([0-9])', '\1-\4', 'g'),                      -- 000-115m
    '(\s)(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)+(\s)', ' - ', 'g'),                               -- a dash between words
    '(^|\s)(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)+', '\1', 'g'),                                  -- an opening quote
    '(Ã¢|â)(\?|�|ï¿½|Â|¦|¢)+', ' - ', 'g'),                                       -- a dash inside text
    '(Ã|Â)(\?|�|ï¿½|Â|¦|¢|°|Ã)*', ' ', 'g'),                                     -- anything else
    '\s{2,}', ' ', 'g')
$$;

create or replace function etl.clean_title(t text) returns text
language sql immutable parallel safe as $$
  select case
    -- Bangla read as Windows-1252 twice: the letters are lost
    when t ~ '(Ã Â¦|Ã Â§).*(Ã Â¦|Ã Â§).*(Ã Â¦|Ã Â§)' then null
    else (select case when x ~ '[A-Za-zঀ-৿]' then x end from (select nullif(btrim(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(etl.fix_mojibake(coalesce(t, '')),
      '\s+\d{1,2}-[A-Za-z]{3}-\d{4}(\s+\d{1,2}:\d{2})?\s*$', ''),                 -- trailing date
      '\s+APP-\d+\s*$', ''),
      '^\s*((ID\s*(No)?[\s:#.\-]*\d+|(Memo\s*)?No\s*[:.\-]\s*[\d.\-/]+\d|Memo[\s:.\-]*(No)?[\s:.\-]*[\d.]+|Date[d]?[\s:.\-]*\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4}|Dt[\s:.\-]*\d{1,2}[./\-]\d{1,2}[./\-]\d{2,4}|&\s*Package\s*No\.?\s*\S+)[\s,;:.\-]*)+', '', 'i'),
      -- a leading package number: one token with two or more '/' and a digit ("Oil/4thQ/ 2025-2026")
      -- (and any further such tokens), only when at least three words follow
      '^\s*(?=\S*\d)[^\s/]*/[^\s/]*/\S*(\s+(?=\S*\d)\S*/\S*)*(\s+\d{4}-\d{2,4})?\s+(?=\S+\s+\S+\s+\S+)', ''),
      '\s+', ' ', 'g'), ' -,;:.&'), '') as x) y)
  end
$$;

-- Text as the page printed it, with the HTML character references the collectors left in decoded
-- (second independent check of R1: 14 relief titles showed "ঘূর্ণিঝড় &#39;ফণী&#39;"): &quot; &amp;
-- &apos; &lt; &gt; &nbsp; and numeric references; anything else is left as it is.
create or replace function etl.html_text(t text) returns text
language plpgsql immutable parallel safe as $f$
declare m text[]; out text := t;
begin
  if out is null or out !~ '&' then return out; end if;
  out := replace(replace(replace(replace(replace(replace(out, '&quot;', '"'), '&apos;', ''''), '&lt;', '<'), '&gt;', '>'), '&nbsp;', ' '), '&#160;', ' ');
  for m in select regexp_matches(out, '&#([0-9]{1,6});', 'g') loop
    if m[1]::int between 32 and 1114111 and m[1]::int not between 55296 and 57343 then
      out := replace(out, '&#' || m[1] || ';', chr(m[1]::int));
    end if;
  end loop;
  for m in select regexp_matches(out, '&#[xX]([0-9a-fA-F]{1,6});', 'g') loop
    if ('x' || lpad(m[1], 8, '0'))::bit(32)::int between 32 and 1114111 then
      out := replace(out, '&#x' || m[1] || ';', chr(('x' || lpad(m[1], 8, '0'))::bit(32)::int));
      out := replace(out, '&#X' || m[1] || ';', chr(('x' || lpad(m[1], 8, '0'))::bit(32)::int));
    end if;
  end loop;
  return replace(out, '&amp;', '&');
end $f$;

-- A title as letters and digits only, lower case: two plan lines whose descriptions differ only in
-- spacing, case or punctuation say the same thing (plan versions, 10_links.sql).
create or replace function etl.title_norm(t text) returns text
language sql immutable parallel safe as $$
  select nullif(regexp_replace(lower(coalesce(t, '')), '[^a-z0-9ঀ-৿]+', '', 'g'), '')
$$;
-- One title contains the other: the first 30 letters and digits of one occur in the other. A plan
-- title often carries its package code in front of the contract's title ("WR-160: Annual
-- maintenance …"); two titles that are merely alike ("Supply of Indigenous Buffalo" / "Supply of
-- Murrah Buffalo") do not contain one another. Used for links whose titles have trigram
-- similarity under 0.9 (fourth independent check, 9 Dec 2026; measured in 10_links.sql).
create or replace function etl.title_contained(a text, b text) returns bool
language sql immutable parallel safe as $$
  select coalesce(position(left(etl.title_norm(a), 30) in etl.title_norm(b)) > 0
               or position(left(etl.title_norm(b), 30) in etl.title_norm(a)) > 0, false)
$$;

-- ------------------------------------------------------------------------------------------
-- Work stage (docs/DATA.md §3). One rule for every kind of work; the inputs are what the build
-- knows about the work's most advanced members.
--   n_contract     contracts in the work (0 when none)
--   n_completed    of those, how many have a published completion (eCMS "Completed" line or an
--                  experience certificate); for portal works 1 when the portal says done
--   has_tender     the work has a tender notice
--   tender_cancelled  the latest tender notice is cancelled
--   closes_at      closing time of the latest tender notice, Dhaka wall clock
--   now_local      the time it is now in Dhaka (wall clock)
--   ongoing_known  a source says the work is going on without a contract (portal works, ADP
--                  projects): under_way rather than planned
--   contract_terminated  the latest tender notice says "Contract Terminated": the contract was
--                  ended before completion, so the work is not under way any more (cancelled)
drop function if exists etl.work_stage(int, int, bool, bool, timestamp, timestamp, bool);
create or replace function etl.work_stage(
  n_contract int, n_completed int, has_tender bool, tender_cancelled bool,
  closes_at timestamp, now_local timestamp, ongoing_known bool default false,
  contract_terminated bool default false)
returns text language sql immutable parallel safe as $$
  select case
    when coalesce(n_contract, 0) > 0 and coalesce(n_completed, 0) >= n_contract then 'completed'
    when coalesce(n_contract, 0) > 0 and coalesce(contract_terminated, false) then 'cancelled'
    when coalesce(n_contract, 0) > 0 then 'under_way'
    when coalesce(n_completed, 0) > 0 then 'completed'
    when coalesce(ongoing_known, false) then 'under_way'
    when coalesce(has_tender, false) and coalesce(tender_cancelled, false) then 'cancelled'
    when coalesce(has_tender, false) and closes_at > now_local then 'tender_open'
    when coalesce(has_tender, false) then 'tender_closed'
    else 'planned'
  end
$$;

-- Overdue: the date the work was due has passed and a source that would show completion still
-- shows the work as not completed. A contract that no status source covers (no eCMS line, no
-- certificate: about 75% of contracts) is never called overdue - nothing published says it is
-- unfinished, so the build cannot say it is late. due = the later of the planned completion and
-- the end the status source itself prints (an eCMS end later than the award's planned completion
-- is an extension).
drop function if exists etl.work_overdue(text, date, bool, date);
create or replace function etl.work_overdue(
  stage text, due date, status_published bool, today date)
returns bool language sql immutable parallel safe as $$
  select coalesce(stage = 'under_way' and status_published and due < today, false)
$$;

-- Is an "unfinished" status still news? eCMS keeps the status of a line's first harvest and never
-- updates it, and the experience certificate copies it (docs/SOURCE.md, trap "eCMS status is
-- stale"): 15,717 'Ongoing' lines ended more than a year ago. No harvest date per line survives,
-- so the line's own end date is the only clock: 'Ongoing' counts as published only while that end
-- is less than etl.threshold('status_stale_days') in the past. An older 'Ongoing' says nothing
-- about today: the work's completion is then "not published". The same clock applies to the
-- portal's "বাস্তবায়নাধীন" and the work's end date there. 'Completed' never goes stale.
create or replace function etl.status_unfinished_current(status_end date, today date)
returns bool language sql immutable parallel safe as $$
  select coalesce(status_end >= today - etl.threshold('status_stale_days')::int, false)
$$;

-- When was a tender cancelled? egp_tender_status.cancelled_at is when the warehouse first SAW the
-- cancellation. Its first run back-filled every cancellation it found with that day (6,338
-- tenders on 2026-08-12, many closed years earlier). Since then the warehouse sees a cancellation
-- within days (99% within two weeks of closing). So the date is used only when it is not the
-- first observation day and not more than etl.threshold('cancel_seen_late_days') after the
-- closing; otherwise the cancellation date is unknown (NULL).
create or replace function etl.cancelled_on(cancelled_at timestamptz, closes_at timestamptz, first_seen date)
returns date language sql immutable parallel safe as $$
  select case
    when cancelled_at is null then null
    when (cancelled_at at time zone 'Asia/Dhaka')::date <= first_seen then null
    when closes_at is not null
         and cancelled_at > closes_at + make_interval(days => etl.threshold('cancel_seen_late_days')::int) then null
    else (cancelled_at at time zone 'Asia/Dhaka')::date end
$$;

-- A place name used as the grade of a material, not as a place: "Sylhet sand" is coarse sand of a
-- stated fineness, bought all over the country (fourth independent check, 9 Dec 2026: it put 170
-- works from offices in other districts into Sylhet district). Taken out of a text before the
-- text is searched for the place it names (30_place.sql). No word boundaries: the texts run words
-- together ("Coarse sandSylhet sand", "Sylhet SandLocal Sand").
create or replace function etl.material_grade_re() returns text language sql immutable parallel safe as $$
  select '(sylhet[\s''’-]*(coarse|type|quality|origin|grade)?[\s-]*sand|সিলেট[ীের]?\s*(বালু|বালি))' $$;

-- A place named only as one end of a road's name is not where the work is (review round 4,
-- 10 Dec 2026): "Dhaka (Jatrabari)-Cumilla-Chattogram-Cox's Bazar-Teknaf National Highway (N-1)"
-- put 268 works let by road divisions in Cumilla, Chattogram, Dhaka and Feni into Teknaf, and
-- "Comilla-Lalmai-Chandpur-Lakshmipur-Begumganj Road (R-140)" works of Chandpur and Lakshmipur
-- into Lalmai. Taken out of a text before it is searched for the place it names (30_place.sql):
--   * three or more hyphen-joined names ending in a road word ("A-B-C Road", "A-B-C Zila Highway");
--   * two such names when a road number follows ("Ramu-Naikhongchhari Road (Z-1001)");
--   * names run together before "Road" ("ComillaLalmaiChandpur Road", case-sensitive, below);
--   * a quoted project name ("under the project of "Establishment of Jetties … at Teknaf …""), also
--     inside a record's JSON lot text, where the quote is escaped (\").
-- A two-name road without a number ("Kushtia-Meherpur road") stays: most are local roads.
-- (30_place.sql also leaves the record's project_name out: a project's name lists all its sites.)
-- Each name is at most three words and has no digits; Postgres caps a bound at 255.
create or replace function etl.road_name_re() returns text language sql immutable parallel safe as $re$
  select '(?:' || e || '(?:' || s || e || '){2,}' || t || '(?:' || n || ')?)'
      || '|(?:' || e || s || e || t || n || ')'
      || '|(?:project\s+(?:of\s+|named\s+|titled\s+)?\\?["“][^"“”]{15,250}["”])'
    from (select '[^\s,;:"“”()\[\]0-9\-–—]+(?:\s+[^\s,;:"“”()\[\]0-9\-–—]+){0,2}(?:\s*\([^()]*\))?' as e,
                 '\s*[-–—]\s*' as s,
                 '\s*(?:(?:national|regional|zila|zilla|district|feeder)\s+)?(?:(?:highways?|expressways?|roads?|rd|sarak|sharak)(?:\M|(?=n\s*-?\s*[0-9]))|মহাসড়ক|সড়ক)' as t,
                 '\s*\(?\s*[NRZ]\s*-?\s*[0-9]+\s*\)?' as n) x
$re$;

create or replace function etl.strip_road_names(t text) returns text language sql immutable parallel safe as $$
  select regexp_replace(regexp_replace(t, '(?:[A-Z][a-z]{2,}){3,}\s*(?:Road|Highway)', ' ', 'g'),
                        etl.road_name_re(), ' ', 'gi') $$;

-- ------------------------------------------------------------------------------------------
-- Bangla text arrives with য় ড় ঢ় either as one code point (U+09DF, U+09DC, U+09DD) or as the base
-- letter + nukta (U+09BC); the portals mostly use the single code point, this file's literals are
-- typed with the nukta. A literal compared with source text must match both (review round 2,
-- 9 Dec 2026: 'বাস্তবায়িত' typed with the nukta read the status of 3,238 council lines and
-- missed 9,314 printed with U+09DF). bn_fold gives one spelling; bn_either turns a pattern into
-- one that matches both spellings (not inside a bracket expression).
create or replace function etl.bn_fold(t text) returns text
language sql immutable parallel safe as $$
  select replace(replace(replace(t, U&'\09AF\09BC', U&'\09DF'), U&'\09A1\09BC', U&'\09DC'), U&'\09A2\09BC', U&'\09DD')
$$;
create or replace function etl.bn_either(re text) returns text
language sql immutable parallel safe as $$
  select replace(replace(replace(etl.bn_fold(re),
           U&'\09DF', '(?:' || U&'\09DF' || '|' || U&'\09AF\09BC' || ')'),
           U&'\09DC', '(?:' || U&'\09DC' || '|' || U&'\09A1\09BC' || ')'),
           U&'\09DD', '(?:' || U&'\09DD' || '|' || U&'\09A2\09BC' || ')')
$$;

-- A council portal's status column, read in either encoding: 'বাস্তবায়নাধীন' (under way),
-- 'বাস্তবায়িত' (implemented), 'প্রস্তাবিত' (proposed), else null. The values returned are the
-- spellings 50_work.sql and the checks compare with.
create or replace function etl.council_status(status_text text) returns text
language sql immutable parallel safe as $$
  select case when etl.bn_fold(status_text) ~ etl.bn_fold('বাস্তবায়নাধীন') then 'বাস্তবায়নাধীন'
              when etl.bn_fold(status_text) ~ etl.bn_fold('বাস্তবায়িত') then 'বাস্তবায়িত'
              when etl.bn_fold(status_text) ~ etl.bn_fold('প্রস্তাবিত') then 'প্রস্তাবিত' end
$$;
-- Done: the status says implemented, or the progress column says 100% / "শতভাগ" / "সম্পন্ন".
create or replace function etl.council_done(status_text text, progress_text text) returns bool
language sql immutable parallel safe as $$
  select etl.council_status(status_text) is not distinct from 'বাস্তবায়িত'
      or coalesce(etl.bn_fold(progress_text), '') ~ '^\s*(100|১০০)\s*%?\s*$|শতভাগ|সম্পন্ন'
$$;

-- The warehouse's redaction marks ("[ব্যক্তিগত তথ্য অপসারিত — PDPO-2025/RTI-7]", "[redacted-mobile]",
-- a roster mark with one nested inside) are not what the portal printed: shown as "[…]" (review
-- round 2: they read as a programme's or a status's name). A field that was nothing but marks is
-- left out (etl.redaction_only).
create or replace function etl.redaction_re() returns text language sql immutable parallel safe as $$
  select '\[[^][]*(অপসারিত|PDPO-|redacted)[^][]*\]' $$;
create or replace function etl.unredact(t text) returns text language sql immutable parallel safe as $$
  -- twice: the inner mark first, then the roster mark around it
  select case when t ~ etl.redaction_re()
    then regexp_replace(regexp_replace(regexp_replace(t, etl.redaction_re(), '[…]', 'g'),
                                       '\[[^][]*(অপসারিত|PDPO-|redacted)([^][]|\[…\])*\]', '[…]', 'g'),
                        '\[…\](\s*\[…\])+', '[…]', 'g')
    else t end $$;
create or replace function etl.redaction_only(t text) returns bool language sql immutable parallel safe as $$
  select coalesce(btrim(regexp_replace(etl.unredact(t), '\[…\]', '', 'g'), ' .,;:-—/()') = '' and t ~ '(অপসারিত|PDPO-|redacted)', false) $$;
create or replace function etl.unredact_jsonb(j jsonb) returns jsonb language plpgsql immutable parallel safe as $$
begin
  return case jsonb_typeof(j)
    when 'string' then to_jsonb(etl.unredact(j #>> '{}'))
    when 'object' then (select coalesce(jsonb_object_agg(k, etl.unredact_jsonb(v)), '{}'::jsonb) from jsonb_each(j) e(k, v)
                         where not (jsonb_typeof(v) = 'string' and etl.redaction_only(v #>> '{}')))
    when 'array' then (select coalesce(jsonb_agg(etl.unredact_jsonb(v) order by i), '[]'::jsonb) from jsonb_array_elements(j) with ordinality a(v, i))
    else j end;
end $$;

-- ------------------------------------------------------------------------------------------
-- National ID numbers (CLAUDE.md: never shown). Some firms print an NID in their address
-- ("…Dhamrai, Dhaka, NID: <10 digits>"; every number in this file and its tests is made up - a
-- real one from the source must never be copied into the repository). Masked wherever text is published: a number of 10-17
-- digits (Bangladesh NIDs have 10, 13 or 17) after an NID / national ID / smart card / voter ID
-- label, English or Bangla. Bare long numbers are left alone: on 9 Dec 2026 every bare 13- and
-- 17-digit number in the records was a budget code, a contract number or a chainage.
create or replace function etl.nid_label() returns text language sql immutable parallel safe as $$
  select '(\m(n\.?\s?i\.?\s?d|national\s*id\w*|smart\s*card|voter\s*id)|' || etl.bn_either('জাতীয়\s*পরিচয়') || '\S*|এনআইডি|ভোটার\s*আইডি)' $$;
-- Between the label and the number: up to 25 characters that are not digits, letters included
-- ("National Identity Card No. 1234567890", "NID Number: …"; independent check 3, 9 Dec 2026:
-- the earlier gap allowed no letters except a bare "no", so "Card No." hid the number), and no
-- bracket: "nid [number removed] Mob 01700000000" is a masked number and then a phone.
create or replace function etl.has_nid(t text) returns bool language sql immutable parallel safe as $$
  select coalesce(t ~* (etl.nid_label() || '[^][0-9০-৯]{0,25}[0-9০-৯][0-9০-৯ -]{8,20}[0-9০-৯]'), false) $$;
create or replace function etl.mask_nid(t text) returns text language sql immutable parallel safe as $$
  select case when etl.has_nid(t) then
    regexp_replace(t, '(' || etl.nid_label() || '[^][0-9০-৯]{0,25})[0-9০-৯][0-9০-৯ -]{8,20}[0-9০-৯]',
                   '\1[number removed]', 'gi')
    else t end $$;
-- every string inside a jsonb value (keys and numbers untouched)
create or replace function etl.mask_nid_jsonb(j jsonb) returns jsonb language plpgsql immutable parallel safe as $$
begin
  return case jsonb_typeof(j)
    when 'string' then to_jsonb(etl.mask_nid(j #>> '{}'))
    when 'object' then (select coalesce(jsonb_object_agg(k, etl.mask_nid_jsonb(v)), '{}'::jsonb) from jsonb_each(j) e(k, v))
    when 'array' then (select coalesce(jsonb_agg(etl.mask_nid_jsonb(v) order by i), '[]'::jsonb) from jsonb_array_elements(j) with ordinality a(v, i))
    else j end;
end $$;

-- An address is not a place for serial numbers: a bare 13- or 17-digit number in an address (the
-- shapes of the older national ID numbers) is masked too, unless it is a phone number with the
-- 880 country code. Found on 9 Dec 2026 in one firm address: "…Kotwali, Chittagong." followed by
-- 13 digits starting with 15 (the Chattogram district code). Used on firm and contractor addresses and office addresses.
create or replace function etl.mask_address(t text) returns text language sql immutable parallel safe as $$
  select regexp_replace(etl.mask_nid(t), '(^|[^0-9+])(?!880)([0-9]{17}|[0-9]{13})(?![0-9])', '\1[number removed]', 'g') $$;

-- ------------------------------------------------------------------------------------------
-- The stage a place feed and the place statistics show (work_place.stage): 'overdue' for an
-- overdue work; 'completion_unpublished' for a work under way whose planned completion has
-- passed while no status source says anything current about it (no eCMS line, no certificate,
-- or only a stale 'Ongoing'): 707,423 works on 9 Dec 2026, most signed years ago. Nothing
-- published says they are finished or not, so they are neither "under way" nor "late".
-- A council's line printed "বাস্তবায়নাধীন" (being carried out) with no usable date (the portal
-- printed 01-01-1901, or nothing) and nothing current published is the same: the council said so
-- once, undated, and nothing later followed (review round 3: 1,088 lines, some from FY 2008-09,
-- were shown as live "under way"). `council` is true for a council's work (anchor `L-…`).
drop function if exists etl.feed_stage(text, bool, bool, date, date);
create or replace function etl.feed_stage(stage text, overdue bool, status_published bool,
                                          planned_completion date, today date, council bool default false)
returns text language sql immutable parallel safe as $$
  select case
    when coalesce(overdue, false) then 'overdue'
    when stage = 'under_way' and not coalesce(status_published, false)
         and (planned_completion < today or (planned_completion is null and coalesce(council, false)))
      then 'completion_unpublished'
    else stage end
$$;

-- ------------------------------------------------------------------------------------------
-- Indicator thresholds (docs/SPEC.md feature 7). The one place they are set; the wording in
-- src/lib/i18n/glossary.ts states the same numbers.
create or replace function etl.threshold(name text) returns numeric
language sql immutable parallel safe as $$
  select case name
    when 'single_bidder_bids'          then 1     -- bids received equal to this
    when 'far_from_estimate_share'     then 0.20  -- |contract - estimate| / estimate above this
    when 'dominant_firm_share'         then 0.50  -- one firm's share of an office's value in a FY above this
    when 'dominant_firm_min_contracts' then 5     -- the office signed at least this many contracts that FY
    when 'status_stale_days'           then 365   -- an "Ongoing" whose own end is older says nothing about today
    when 'cancel_seen_late_days'       then 30    -- a cancellation first seen later than this after closing: date unknown
    when 'unit_rate_max_share'         then 0.02  -- a contract below this share of its estimate is a unit price, not a total
    when 'plan_stale_years'            then 2     -- a plan line this many fiscal years old with no tender: "no tender seen"
  end
$$;

-- A contract priced per unit, per month or per call-off (rate contracts, framework agreements,
-- hire, outsourced labour): its "contract value" is a rate or one period, so comparing it with the
-- package estimate says nothing (independent check 3, 9 Dec 2026: Tk 234 against an estimate of
-- Tk 16 lakh for "Supply of Linen Washing", -99.99%). far_from_estimate is not set on these.
create or replace function etl.is_rate_or_hire(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(t ~* ('\m(framework|rate contract|unit rate|rate basis|rate schedule|per (unit|month|day|kg|litre|liter|ton|tonne|piece|pcs|hour|trip|person|head|bed)|monthly|per annum|on hire|hiring|hire of|rental|rent-a|lease|outsourc\w*|labou?r supply|supply of (skilled|unskilled|regular|irregular|daily|casual)'
                         || '|daily (basis|wage)|man ?power|msr|diet|linen washing|washing of linen|catering|cleaning service\w*|security service\w*|janitorial)\M'), false)
$$;

-- The length of road a title says the work covers, in metres, from its chainage ("Ch. 00m-3113m",
-- "Ch: 1000-1750m", "ch. 11+100 km to 28+100 km"); NULL when it states none. Used to tell a work on
-- a stretch of road from a road code that covers a whole network (30_place.sql).
create or replace function etl.chainage_m(v text, unit text) returns numeric
language sql immutable parallel safe as $$
  select case when v ~ '\+' then split_part(v, '+', 1)::numeric * 1000 + split_part(v, '+', 2)::numeric
              else replace(v, ',', '.')::numeric * case when unit = 'km' then 1000 else 1 end end
$$;
create or replace function etl.stated_length_m(t text) returns numeric
language sql immutable parallel safe as $$
  select nullif(abs(etl.chainage_m(m[3], coalesce(m[4], m[2])) - etl.chainage_m(m[1], coalesce(m[2], m[4]))), 0)
    from (select regexp_match(lower(coalesce(t, '')),
      'ch(?:ainage)?\s*[.:\-]?\s*(\d+(?:\+\d{1,3})?(?:[.,]\d+)?)\s*(km|m)?\s*(?:-|to|–)\s*(?:ch\.?\s*)?(\d+(?:\+\d{1,3})?(?:[.,]\d+)?)\s*(km|m)?') as m) x
$$;

-- An e-GP notice that is not a procurement: the system's own demonstration tender ("This is an
-- Invalid Tender. This is used to explain corrigendum process in egp system", T-18659, published in
-- 2016 and "closing" in 2028, was listed as open). Not a work: left out of record and work.
create or replace function etl.is_test_notice(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(t ~* '\mthis is an? (invalid|test|dummy|demo) tender|\mused to explain\M.*\m(process|system)\M|\mfor (e-?gp )?(testing|test|training|demo) purposes? only\M', false)
$$;

-- A council's line (union or upazila portal) whose status the council never published, or
-- published as "প্রস্তাবিত" (proposed), from a fiscal year more than etl.threshold('plan_stale_years')
-- years behind the current one, whose own end date has passed, or with no date at all: still "planned" by the rules, but
-- nothing says the work is still to come (review round 2, 9 Dec 2026: 13,734 council allocations
-- from 1996-97 to 2023-24 read as live "Planned"). The app says "planned, no later news".
create or replace function etl.council_plan_stale(stage text, is_council bool, fiscal_year text,
                                                  planned_completion date, today date)
returns bool language sql immutable parallel safe as $$
  select coalesce(stage = 'planned' and is_council
                  and ((fiscal_year ~ '^\d{4}'
                        and left(fiscal_year, 4)::int + etl.threshold('plan_stale_years')::int < left(etl.fy(today), 4)::int)
                       or planned_completion < today
                       -- a line with no date at all: nothing says it is still to come either
                       -- (7,547 lines on 9 Dec 2026)
                       or (fiscal_year is null and planned_completion is null)), false)
$$;

-- A plan line whose fiscal year is more than etl.threshold('plan_stale_years') years behind the
-- current one, with no tender and no contract seen: still "planned" by the rules, but the app says
-- "planned (no tender seen)" (work.plan_stale) instead of presenting it as coming work.
create or replace function etl.plan_stale(stage text, n_plans int, n_tenders int, n_contracts int,
                                          fiscal_year text, today date)
returns bool language sql immutable parallel safe as $$
  select coalesce(stage = 'planned' and n_plans > 0 and coalesce(n_tenders, 0) = 0 and coalesce(n_contracts, 0) = 0
                  and fiscal_year ~ '^\d{4}'
                  and left(fiscal_year, 4)::int + etl.threshold('plan_stale_years')::int < left(etl.fy(today), 4)::int, false)
$$;

-- ------------------------------------------------------------------------------------------
-- Work type (docs/DATA.md §4). English titles are read as noun phrases: the object of the first
-- "construction of / supply of / repair of …" is the head, and the head noun is the last
-- keyword in it ("primary school connecting road" is a road, "RCC girder bridge on X road" a
-- bridge). A generic building head ("boundary wall", "quarter") takes its type from the place
-- it is at ("… at Patiya Upazila Health Complex"). Repair of buildings, vehicles and equipment is
-- repair_maintenance; repair of roads, bridges, embankments and water or power lines stays with
-- the thing repaired. Anything unsure is 'other'.

create or replace function etl.wt_keywords() returns jsonb
language sql immutable parallel safe as $$ select '{
  "road":"road","roads":"road","rd":"road","highway":"road","street":"road","footpath":"road",
  "foot path":"road","pavement":"road","carpeting":"road","hbb":"road","herring bone":"road",
  "herringbone":"road","soling":"road","bituminous":"road","dbs":"road","wearing course":"road",
  "uzr":"road","r&h":"road","laning":"road","walkway":"road","sidewalk":"road","footway":"road","ramp":"road",
  "bridge":"bridge_culvert","culvert":"bridge_culvert","girder":"bridge_culvert",
  "flyover":"bridge_culvert","overpass":"bridge_culvert","viaduct":"bridge_culvert",
  "footbridge":"bridge_culvert","foot over bridge":"bridge_culvert","sanko":"bridge_culvert",
  "school":"building_education","college":"building_education","madrasa":"building_education",
  "madrasha":"building_education","madrasah":"building_education","madrassa":"building_education",
  "university":"building_education","institute":"building_education","academic":"building_education",
  "classroom":"building_education","class room":"building_education","gps":"building_education",
  "polytechnic":"building_education","kindergarten":"building_education","dakhil":"building_education",
  "alim":"building_education","fazil":"building_education","kamil":"building_education",
  "ttc":"building_education","pti":"building_education","rngps":"building_education",
  "hospital":"building_health","clinic":"building_health","health complex":"building_health",
  "health centre":"building_health","health center":"building_health","uhc":"building_health",
  "family welfare":"building_health","fwc":"building_health","mch":"building_health",
  "medical college":"building_health","isolation ward":"building_health","ward block":"building_health",
  "embankment":"irrigation_embankment","dyke":"irrigation_embankment","dike":"irrigation_embankment",
  "sluice":"irrigation_embankment","regulator":"irrigation_embankment","irrigation":"irrigation_embankment",
  "khal":"irrigation_embankment","canal":"irrigation_embankment","river":"irrigation_embankment",
  "bank protection":"irrigation_embankment","revetment":"irrigation_embankment","groyne":"irrigation_embankment",
  "spur":"irrigation_embankment","dredging":"irrigation_embankment","hard point":"irrigation_embankment",
  "polder":"irrigation_embankment","wmo":"irrigation_embankment","drainage":"irrigation_embankment",
  "re-excavation":"irrigation_embankment","flood wall":"irrigation_embankment","protection wall":"irrigation_embankment","geobag":"irrigation_embankment",
  "geobags":"irrigation_embankment","geo bag":"irrigation_embankment","water body":"irrigation_embankment","re excavation":"irrigation_embankment",
  "water supply":"water_sanitation","tube well":"water_sanitation","tubewell":"water_sanitation",
  "dtw":"water_sanitation","stw":"water_sanitation","hand pump":"water_sanitation","pipeline":"water_sanitation",
  "pipe line":"water_sanitation","water treatment":"water_sanitation","wtp":"water_sanitation",
  "reservoir":"water_sanitation","overhead tank":"water_sanitation","sanitation":"water_sanitation",
  "latrine":"water_sanitation","toilet":"water_sanitation","wash block":"water_sanitation",
  "drain":"water_sanitation","sewer":"water_sanitation","sewerage":"water_sanitation",
  "septic":"water_sanitation","fsm":"water_sanitation","water point":"water_sanitation",
  "rain water":"water_sanitation","rainwater":"water_sanitation","psf":"water_sanitation",
  "pond":"water_sanitation","water":"water_sanitation","washroom":"water_sanitation","production well":"water_sanitation",
  "electrification":"electricity","electric":"electricity","electrical":"electricity",
  "substation":"electricity","sub-station":"electricity","transformer":"electricity",
  "solar":"electricity","street light":"electricity","streetlight":"electricity","lighting":"electricity",
  "lamp post":"electricity","distribution line":"electricity","transmission line":"electricity",
  "feeder":"electricity","power plant":"electricity","energy meter":"electricity","prepaid meter":"electricity",
  "electricity":"electricity","grid":"electricity","kv":"electricity","switchgear":"electricity","conductor":"electricity",
  "market":"market_ghat","bazar":"market_ghat","bazaar":"market_ghat","hat":"market_ghat","haat":"market_ghat",
  "ghat":"market_ghat","jetty":"market_ghat","landing station":"market_ghat","launch terminal":"market_ghat",
  "pontoon":"market_ghat","slaughter house":"market_ghat","kitchen market":"market_ghat","growth centre":"market_ghat",
  "mosque":"religious_community","masjid":"religious_community","temple":"religious_community",
  "mandir":"religious_community","church":"religious_community","pagoda":"religious_community",
  "eidgah":"religious_community","graveyard":"religious_community","cremation":"religious_community",
  "eid gah":"religious_community","eid ghah":"religious_community","eidghah":"religious_community","eidgh":"religious_community",
  "idgah":"religious_community","id gah":"religious_community","eidga":"religious_community",
  "community centre":"religious_community","community center":"religious_community",
  "auditorium":"religious_community","park":"religious_community","playground":"religious_community",
  "stadium":"religious_community","shaheed minar":"religious_community","memorial":"religious_community",
  "monument":"religious_community","library":"religious_community","mazar":"religious_community","mondir":"religious_community","puja":"religious_community",
  "flat":"building_other","flats":"building_other",
  "building":"building_other","bhaban":"building_other","bhavan":"building_other","office":"building_other",
  "quarter":"building_other","quarters":"building_other","residence":"building_other",
  "dormitory":"building_other","barrack":"building_other","shed":"building_other","garage":"building_other",
  "boundary wall":"building_other","gate":"building_other","guard room":"building_other",
  "complex":"building_other","shelter":"building_other","fire station":"building_other",
  "rest house":"building_other","circuit house":"building_other","parishad":"building_other",
  "room":"building_other","roof":"building_other","ceiling":"building_other","plaster":"building_other","tiles":"building_other",
  "corridor":"building_other","hall":"building_other","wall":"building_other","rest room":"building_other",
  "hostel":"building_other","police station":"building_other","thana":"building_other",
  "vehicle":"vehicles_equipment","car":"vehicles_equipment","jeep":"vehicles_equipment",
  "pick-up":"vehicles_equipment","pickup":"vehicles_equipment","motorcycle":"vehicles_equipment",
  "motor cycle":"vehicles_equipment","bus":"vehicles_equipment","truck":"vehicles_equipment",
  "ambulance":"vehicles_equipment","boat":"vehicles_equipment","vessel":"vehicles_equipment",
  "ship":"vehicles_equipment","ferry":"vehicles_equipment","dredger":"vehicles_equipment",
  "engine":"vehicles_equipment","tyre":"vehicles_equipment","tire":"vehicles_equipment",
  "battery":"vehicles_equipment","spare parts":"vehicles_equipment","spares":"vehicles_equipment",
  "machinery":"vehicles_equipment","machine":"vehicles_equipment","machines":"vehicles_equipment",
  "equipment":"vehicles_equipment","equipments":"vehicles_equipment","tools":"vehicles_equipment",
  "pump":"vehicles_equipment","generator":"vehicles_equipment","crane":"vehicles_equipment",
  "excavator":"vehicles_equipment","dozer":"vehicles_equipment","loader":"vehicles_equipment",
  "tractor":"vehicles_equipment","lift":"vehicles_equipment","elevator":"vehicles_equipment",
  "air conditioner":"vehicles_equipment","ac":"vehicles_equipment","air cooler":"vehicles_equipment","air coolers":"vehicles_equipment",
  "cctv":"vehicles_equipment","cc camera":"vehicles_equipment","sound system":"vehicles_equipment",
  "refrigerator":"vehicles_equipment","fan":"vehicles_equipment","fire extinguisher":"vehicles_equipment",
  "weapon":"vehicles_equipment","ammunition":"vehicles_equipment","drone":"vehicles_equipment","roller":"vehicles_equipment",
  "hand cart":"vehicles_equipment","cart":"vehicles_equipment","pick up":"vehicles_equipment","sewing machine":"vehicles_equipment",
  "photocopier machine":"it_office_supplies","photocopy machine":"it_office_supplies","photocopies":"it_office_supplies",
  "textbooks":"it_office_supplies","textbook":"it_office_supplies","pabx":"it_office_supplies","ip":"it_office_supplies",
  "medical gas pipeline":"building_health","medical gas system":"building_health","medical gas line":"building_health","incubator":"medical_supplies","x ray":"medical_supplies","ips":"electricity","reb":"electricity","pbs":"electricity",
  "ohd":"electricity","overhead line":"electricity","sub station":"electricity","bridge approach":"road",
  "jame":"religious_community","jam":"religious_community","mosjid":"religious_community","masjed":"religious_community",
  "gravayed":"religious_community","kabarsthan":"religious_community","investigation":"consultancy_services",
  "arboriculture":"other","guide wall":"road","bfs":"road","pump house":"irrigation_embankment",
  "irrigation drain":"irrigation_embankment",
  "office equipment":"it_office_supplies","office equipments":"it_office_supplies","printer cart":"it_office_supplies",
  "calender":"it_office_supplies","calendar":"it_office_supplies","envelope":"it_office_supplies",
  "note book":"it_office_supplies","notebook":"it_office_supplies","diary":"it_office_supplies","file cover":"it_office_supplies",
  "stationeries":"it_office_supplies","folder":"it_office_supplies","folders":"it_office_supplies","file folder":"it_office_supplies",
  "sports goods":"other","sports items":"other","sports":"other","crockery":"other","crokaries":"other","crockeries":"other",
  "floor":"building_other","floors":"building_other","fari":"building_other","door":"building_other","doors":"building_other",
  "window":"building_other","windows":"building_other","grill":"building_other",
  "llp":"irrigation_embankment","cusec":"irrigation_embankment","cuseec":"irrigation_embankment",
  "buried pipe":"irrigation_embankment","burried pipe":"irrigation_embankment","buried pipe line":"irrigation_embankment",
  "burried pipe line":"irrigation_embankment","buried pipeline":"irrigation_embankment","burried pipeline":"irrigation_embankment",
  "car parking":"building_other","storage house":"building_other","storage houses":"building_other",
  "store house":"building_other","godown":"building_other","warehouse":"building_other","cold storage":"building_other",
  "lift gate":"irrigation_embankment","flap gate":"irrigation_embankment","house connection":"water_sanitation",
  "house connections":"water_sanitation","asthma":"building_health","rps":"building_education","mosquito":"other","plantation":"other","tree":"other","uniforms":"other","uniform":"other",
  "medicine":"medical_supplies","medicines":"medical_supplies","drug":"medical_supplies",
  "drugs":"medical_supplies","msr":"medical_supplies","surgical":"medical_supplies",
  "reagent":"medical_supplies","reagents":"medical_supplies","re agent":"medical_supplies","re agents":"medical_supplies","vaccine":"medical_supplies",
  "syringe":"medical_supplies","medical equipment":"medical_supplies","medical device":"medical_supplies",
  "medical devices":"medical_supplies","x-ray":"medical_supplies","ultrasound":"medical_supplies",
  "ecg":"medical_supplies","oxygen":"medical_supplies","hospital equipment":"medical_supplies",
  "dental":"medical_supplies","ppe":"medical_supplies","sanitizer":"medical_supplies",
  "mask":"medical_supplies","gloves":"medical_supplies","medical":"medical_supplies",
  "lab equipment":"medical_supplies","laboratory":"medical_supplies","chemicals":"medical_supplies",
  "computer":"it_office_supplies","computers":"it_office_supplies","laptop":"it_office_supplies",
  "desktop":"it_office_supplies","printer":"it_office_supplies","scanner":"it_office_supplies",
  "photocopier":"it_office_supplies","photocopy":"it_office_supplies","toner":"it_office_supplies",
  "cartridge":"it_office_supplies","ups":"it_office_supplies","server":"it_office_supplies",
  "software":"it_office_supplies","network":"it_office_supplies","ict":"it_office_supplies",
  "it":"it_office_supplies","stationery":"it_office_supplies","stationary":"it_office_supplies",
  "paper":"it_office_supplies","furniture":"it_office_supplies","furnitures":"it_office_supplies",
  "chair":"it_office_supplies","chairs":"it_office_supplies","table":"it_office_supplies",
  "almirah":"it_office_supplies","printing":"it_office_supplies","forms":"it_office_supplies",
  "multimedia":"it_office_supplies","projector":"it_office_supplies","books":"it_office_supplies",
  "book":"it_office_supplies","register":"it_office_supplies","tab":"it_office_supplies","tablet":"it_office_supplies",
  "rice":"food_relief","wheat":"food_relief","food":"food_relief","dietary":"food_relief",
  "diet":"food_relief","ration":"food_relief","lentil":"food_relief","dal":"food_relief",
  "edible oil":"food_relief","soybean oil":"food_relief","sugar":"food_relief","flour":"food_relief",
  "atta":"food_relief","milk":"food_relief","relief":"food_relief","blanket":"food_relief",
  "blankets":"food_relief","vgf":"food_relief","vgd":"food_relief","tarpaulin":"food_relief",
  "dry food":"food_relief","biscuit":"food_relief","biscuits":"food_relief","paddy":"food_relief",
  "consultancy":"consultancy_services","consultant":"consultancy_services","consulting":"consultancy_services",
  "consultants":"consultancy_services","survey":"consultancy_services","feasibility":"consultancy_services",
  "study":"consultancy_services","supervision":"consultancy_services","audit":"consultancy_services",
  "training":"consultancy_services","outsourcing":"consultancy_services","manpower":"consultancy_services",
  "labour":"consultancy_services","labor":"consultancy_services","security service":"consultancy_services",
  "security services":"consultancy_services","cleaning":"consultancy_services","janitorial":"consultancy_services",
  "catering":"consultancy_services","insurance":"consultancy_services","advertisement":"consultancy_services",
  "services":"consultancy_services","service":"consultancy_services","design":"consultancy_services",
  "hiring":"consultancy_services","event":"consultancy_services","courier":"consultancy_services"
}'::jsonb $$;

-- Verbs whose object is repaired rather than built.
create or replace function etl.wt_is_repair(t text) returns bool
language sql immutable parallel safe as $$
  select t ~ '\m(repair|repairs|repairing|reapir|maintenance|renovation|renovations|renovating|overhaul|overhauling|servicing|painting|white ?wash|re-?roofing|retrofitting|tiles|plaster|renewal|renewing|replacement|replacing)\M'
$$;

create or replace function etl.work_type_en1(p_title text, p_nature text) returns text
language plpgsql immutable parallel safe as $$
declare
  kw jsonb := etl.wt_keywords();
  verbs text := '(construction|re-?construction|constructing|const\.?|improvement|improvernent|rehabilitation|repair|repairs|repairing|maintenance|renovation|widening|extension|development|installation|install|supply|supplying|procurement|procure|purchase|purchasing|re-?excavation|excavation|establishment|replacement|upgradation|upgrading|strengthening|protection|dredging|overhauling|overhaul|beautification|raising|providing|provision|hiring|printing|modernization|modernisation|fitting|fixing|setting|carrying|conservation|survey|servicing|painting|preparation|cleaning|delivery|shifting|manufacturing|investigation|fabrication|installing|estimate)';
  stop text := '(\s(at|on|in|under|for|from|near|inside|within|beside|along|including|incl|in/c|c/w|with|having|during|of|over|across|beneath|adjacent|by|to)\s|[,;(\[:]).*$';
  t text; head text; rest text; verb text := ''; m text[]; w text[]; n int; i int; j int;
  cat text; c2 text; repair bool; from_head bool := true; from_rest bool := false; parts text[]; tok text;
begin
  t := lower(coalesce(p_title, ''));
  t := regexp_replace(t, '[“”"`’]', '', 'g');
  if t ~ '\m(arboriculture|tree plantation|mosquito)' then return 'other'; end if;
  -- a road surface named first is road work, whatever landmark the road runs to (review round 4:
  -- "(1) BFS road from … towards Eidgah …", "Estimate for Brick Flat Soling of … Bazar Pucca Road
  -- To Mosque Road", "Improvement By BFS … Jame Mosque Road")
  -- (not "CC road side drain", "RCC road culvert": the drain or culvert is the object)
  head := regexp_replace(t, '^\W*(\(?\d+\s*[.)]\s*)?(estimate\s+(for|of)\s+)?', '');
  if (head ~ '^(\S+\s+){0,4}?(bfs|hbb|h\.b\.b\.?|brick\s+flat\s+soling|brick\s+soling|herring\s*-?\s*bone|soling)\M'
      or head ~ '^(\S+\s+){0,4}?(cc|rcc|r\.c\.c\.?|pucca|earthen|kacha|bituminous|carpeting)\s+(road|raod|rasta|sarak)\M')
     and head !~ '^(\S+\s+){0,7}?(road|raod|rasta|sarak|soling)(\s+side)?\s+(drain|culvert|bridge|box|guard|retaining|palisading|protection|slope|tree)' then
    return 'road';
  end if;
  head := null;
  -- a road named after a power sub-station or office ("Improvement of Panchbibi GC (REB sub-station)-
  -- Habibpurhat-Madhainagar GC Road from Ch.6782m-12705m", "Polly Biddut Sub-station (Ghior-Jabra
  -- Road) to … Road by BC"): the electricity words are the road's name, the road is the work
  -- (review round 5: 16 such works, about Tk 29 crore, were "electricity work")
  m := regexp_match(t, '^\W*(?:\(?\d+\s*[.)]\s*)?(?:estimate\s+(?:for|of)\s+)?(?:improvement|rehabilitation|periodic\s+maintenance|maintenance|re-?construction|construction|widening|upgradation|repair\w*|development)\s+(?:works?\s+)?(?:of|on)\s+(.{0,160}?)\m(?:road|raod|rasta|sarak)\M');
  if m is not null and m[1] ~ '\m(reb|pbs|sub-?\s?station|power|biddut|bidyut|bidyuth|bidut|\d+\s*kv|grid)\M'
     and m[1] !~ '(\s(and|with|including|incl|for)\s|&|;|\m(electric\w*|transformer|street\s*light|lamp|solar|pole|wiring|generator|feeder|line|cable|rooms?|buildings?|bridges?|culverts?|drains?|box|walls?|guard|palisad\w*|slope|protection|sheds?|gates?|towers?|quarters?|walk\s*way|footpath)\M)' then
    return 'road';
  end if;
  m := null;
  t := regexp_replace(t, '\mestimate\s+(for|of)\s+', '', 'g');
  -- the object of the FIRST verb: after "<verb> [and <verb> …] [works] of", else right after it,
  -- else after an early "of"; a leading quantity ("3 nos of") is skipped
  m := regexp_match(t, '^.*?\m' || verbs || '\M(.*)$');
  if m is not null then
    verb := m[1];
    tok := m[2];
    m := regexp_match(tok, '^((?:\s*(?:,|&|and|/)?\s*' || verbs || '\M)*)(?:\s*(?:,|&|and|/)\s*[a-z\-]+)*(?:\s+works?)?\s+of\s+(.*)$');
    if m is not null then
      verb := verb || ' ' || coalesce(m[1], ''); head := m[3];
    else
      head := regexp_replace(tok, '^((?:\s*(?:,|&|and|/)?\s*' || verbs || '\M)*)\s*', '');
    end if;
  else
    m := regexp_match(t, '^\S+(?:\s+\S+){0,3}?\s+of\s+(.*)$');
    head := coalesce(m[1], t);
  end if;
  head := regexp_replace(head, '^\d+\s*(nos?\.?|numbers?|units?|sets?|pcs\.?|items?)?\s+of\s+', '');
  rest := coalesce(substring(head from '(?:\s(?:at|on|in|under|for|from|near|inside|within|beside|along|including|incl|in/c|c/w|with|having|during|of|over|across|beneath|adjacent|by|to)\s|[,;(\[:]).*$'), '');
  head := regexp_replace(' ' || head, stop, '');   -- a head that starts with "for …" is empty
  repair := etl.wt_is_repair(verb) or etl.wt_is_repair(head);

  -- "X and Y": X is the main object
  parts := array[regexp_replace(head, '\s+(and|&)\s+.*$', ''), head];
  for j in 1 .. 2 loop
    w := regexp_split_to_array(btrim(regexp_replace(parts[j], '[^a-z0-9&]+', ' ', 'g')), '\s+');
    n := coalesce(array_length(w, 1), 0);
    i := n;
    while i >= 1 and cat is null loop
      if i > 2 then cat := kw ->> (w[i-2] || ' ' || w[i-1] || ' ' || w[i]); end if;
      if cat is null and i > 1 then cat := kw ->> (w[i-1] || ' ' || w[i]); end if;
      if cat is null then cat := kw ->> w[i]; end if;
      if cat is null and w[i] ~ 's$' then cat := kw ->> regexp_replace(w[i], 's$', ''); end if;
      if cat is null and w[i] ~ '^\d+(\.\d+)?kv$' then cat := 'electricity'; end if;
      i := i - 1;
    end loop;
    exit when cat is not null;
  end loop;

  -- labour hired for a road, an embankment …: the thing worked on
  if cat = 'consultancy_services' and head ~ '\m(labour|labor|manpower)\M' then
    c2 := substring(rest from '\m(road|highway|embankment|canal|khal|drain)\M');
    if c2 is not null then cat := kw ->> c2; end if;
  end if;

  -- a generic building (or nothing) in the head: the place it is at decides - but goods bought
  -- for a hospital are not a hospital building, and only the words right after the head count
  -- (not a later item of a numbered list)
  if cat = 'building_other' or (cat is null and lower(coalesce(p_nature, '')) not like 'goods%') then
    -- "single storied academic building": the head itself names the institution
    w := regexp_split_to_array(btrim(regexp_replace(regexp_replace(head, '\s\d{1,2}\s*[.)]\s.*$', ''), '[^a-z0-9&]+', ' ', 'g')), '\s+')
         || regexp_split_to_array(btrim(regexp_replace(regexp_replace(rest, '\s\d{1,2}\s*[.)]\s.*$', ''), '[^a-z0-9&]+', ' ', 'g')), '\s+');
    n := coalesce(array_length(w, 1), 0);
    c2 := null;
    for i in 1 .. n loop
      tok := coalesce(kw ->> (w[i] || ' ' || w[i+1]), kw ->> w[i]);
      -- "Kismot Karimpur School raod": a road named after a school is not the school
      continue when coalesce(w[i+1], '') ~ '^(road|raod|rd|sarak|sorok)$';
      if tok in ('building_education', 'building_health', 'religious_community') then c2 := tok; exit; end if;
      if tok = 'market_ghat' and c2 is null then c2 := tok; end if;
    end loop;
    if c2 is not null then from_rest := cat is null; cat := c2; end if;
  end if;


  -- "Char Hazipur Bazar to … House Road": a road from a landmark to another is the road
  if cat in ('market_ghat', 'religious_community', 'building_education', 'building_health')
     and coalesce(substring(t from '\mof\s+(.*)$'), t) ~ '^[^,;]{0,100}?\s(to|towards)\s[^,;]{0,150}?\m(road|raod|rasta|sarak|sorok)\M' then
    cat := 'road';
  end if;

  -- a hospital that is also an institute ("Mental Health Institute and Hospital", "National
  -- Institute of Cardiovascular Diseases and Hospital") is a hospital, unless the title names a
  -- place of teaching too (review round 6: 602 such works, T-1390759 a Tk 22 crore nurses'
  -- dormitory, read "school or college building work")
  if cat = 'building_education' and t ~ '\m(hospital|health\s+complex|clinic)\M'
     and t !~ '\m(medical|nursing|dental)\s+(college|school|institute)|\mcollege\s+hospital|\m(schools?|colleges?|universit\w*|madras\w*|madrasha|polytechnic|kindergarten|class\s?rooms?|academic)\M' then
    cat := 'building_health';
  end if;

  -- nothing in the head: the first keyword anywhere
  if cat is null then
    from_head := false;
    w := regexp_split_to_array(btrim(regexp_replace(t, '[^a-z0-9&]+', ' ', 'g')), '\s+');
    n := coalesce(array_length(w, 1), 0);
    i := 1;
    while i <= n and cat is null loop
      if (i = 1 or w[i-1] not in ('beside', 'near', 'adjacent', 'along', 'from', 'to', 'via'))
         and not (coalesce(w[i+1], '') ~ '^(road|raod|rd|sarak|sorok)$'
                  and (kw ->> w[i]) in ('building_education', 'building_health', 'religious_community', 'market_ghat')) then
        if i < n then cat := kw ->> (w[i] || ' ' || w[i+1]); end if;
        if cat is null then cat := kw ->> w[i]; end if;
        if cat is null and w[i] ~ '^\d+(\.\d+)?kv$' then cat := 'electricity'; end if;
        -- goods are not a building: "linen for the Upazila Health Complex" is a purchase; nor
        -- is a service ("Transportation of … urea fertilizer from … to … Buffer Godown")
        if cat in ('building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat')
           and lower(coalesce(p_nature, '')) ~ '^goods|service' then cat := null; end if;
      end if;
      i := i + 1;
    end loop;
  end if;

  -- a national highway's number ("… Teknaf National Highway (N-1)") says road unless the work
  -- names its own object ("passenger shed at 5th km of … (N-1)", "Footover Bridge … (N-1)"): an
  -- institution found only further on is the end of a stretch ("Road Marking … to BGC Trust
  -- University … (N-1)"; review round 4)
  if t ~ '\(n\s*-?\s*\d{1,3}\)'
     and (cat is null or from_rest
          or (not from_head and cat in ('building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat'))) then
    return 'road';
  end if;

  -- a road id, chainage or road number says road, whatever the road is named after; a voltage
  -- or a power line says electricity
  if coalesce(cat, '') not in ('bridge_culvert', 'irrigation_embankment', 'water_sanitation', 'electricity', 'road')
     and t ~ '\mroad\s*(id|code)\M|\mid\s*(no)?\s*[:.\-]?\s*\d{9}\M|\mch(ainage)?\s*[.:]?\s*\d[\d+.,]*\s*m?\s*(-|to)\s*\d|\([nrz]\s*-?\s*\d{3,4}\)|\d+(st|nd|rd|th)\s*\(p\)' then
    return 'road';
  end if;
  -- (but repair of a building's doors at a sub-station is building repair)
  if t ~ '\d+\s*kv\M|\m(transmission|distribution) line|sub-?station\M' and coalesce(cat, '') not in ('road', 'bridge_culvert')
     and not (repair and from_head and cat = 'building_other')
     -- nor drains from a sub-station to a road (review round 5)
     and not (from_head and cat = 'water_sanitation' and head ~ '\mdrains?\M' and t ~ '\mfrom\s+(the\s+)?sub-?\s?station\s+to\M') then
    return 'electricity';
  end if;

  -- repair of the sanitary or electrical works of a building is building repair
  if repair and cat in ('electricity', 'water_sanitation') and head ~ '\m(sanitary|electrical|electric|plumbing)\M'
     and rest ~ '\m(building|buildings|bhaban|quarters?|quater|office|school|college|hospital|uhc|complex|hall|hostel|residence|dormitory)\M' then
    return 'repair_maintenance';
  end if;

  -- repair of a building, a vehicle or equipment; or repair of something only named further on
  -- ("repair work including installation of AC …"), except roads, bridges and embankments
  if repair and (cat in ('building_education', 'building_health', 'building_other', 'religious_community',
                         'market_ghat', 'vehicles_equipment')
                 or (not from_head and coalesce(cat, '') not in ('road', 'bridge_culvert', 'irrigation_embankment'))
                 or head ~ '\mcivil\M') then
    return 'repair_maintenance';
  end if;
  -- spare parts bought for a repair
  if cat = 'vehicles_equipment' and t ~ '\mspare' and t ~ '\m(repair|repairs|repairing|overhaul\w*|servicing)\M' then
    return 'repair_maintenance';
  end if;
  -- Goods are a purchase, typed by what is bought (independent check 3, 9 Dec 2026: "Supply of
  -- furniture … Library Building" was a religious or community place, "Office Stationeries at
  -- Payra Port" a building, "Sports goods … at Highway Police" road work). A building or place
  -- type on goods holds only when the title starts by building something (a works package filed
  -- as goods); otherwise the first goods keyword in the title, else a plain purchase. A road,
  -- bridge, embankment or water type found outside the object holds only for construction
  -- materials bought for it ("Supply of asphalt materials for … roads").
  if lower(coalesce(p_nature, '')) like 'goods%' then
    if cat in ('building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat')
       and t !~ '^\W*(\d+\s*[.)]\s*)?(construction|const\.?|re-?construction|vertical extension|extension|renovation|repair|repairs|rehabilitation|improvement|development|remaining work)\M' then
      w := regexp_split_to_array(btrim(regexp_replace(t, '[^a-z0-9&]+', ' ', 'g')), '\s+');
      n := coalesce(array_length(w, 1), 0);
      c2 := null;
      for i in 1 .. n loop
        tok := coalesce(kw ->> (w[i] || ' ' || w[i+1]), kw ->> w[i]);
        if tok in ('it_office_supplies', 'vehicles_equipment', 'medical_supplies', 'food_relief', 'electricity') then
          c2 := tok; exit;
        end if;
      end loop;
      return coalesce(c2, 'other');
    end if;
    if cat in ('road', 'bridge_culvert', 'irrigation_embankment', 'water_sanitation') and not from_head
       and substring(t from '^(.*?)(\s(for|at|in|under|to)\s|$)') !~ '\m(materials?|asphalt|bitumen|emulsion|stone|chips?|bricks?|sand|gravels?|boulders?|cement|rods?|geo-?bags?|pipes?|labou?r)\M' then
      return 'other';
    end if;
  end if;
  if cat is null and repair then return 'repair_maintenance'; end if;
  if cat is null and lower(coalesce(p_nature, '')) ~ 'service' then return 'consultancy_services'; end if;
  -- A service that studies, plans, designs or staffs something builds nothing: the sector's word
  -- names the client, not the work (third independent check of R1: "S-35: ORG & MANAGEMENT
  -- STRUCTURE OF REB", a consultancy, was "Electricity work"). Not when the title builds, repairs,
  -- runs or cleans something.
  -- A title that opens with the study ("Feasibility Study and Detailed Design for Construction of
  -- … Bridge", "Feasibility Study on Conservation of Ground Water") is the study, whatever its
  -- nature says (second independent check of the stage-1 fixes, 12 Dec 2026).
  if t ~ '^\W*(feasibility\s+stud(y|ies)|detailed\s+design\s+and\s+feasibility|stud(y|ies)\s+(on|of|for)\M)' then
    return 'consultancy_services';
  end if;
  if lower(coalesce(p_nature, '')) ~ 'service'
     and cat in ('road', 'bridge_culvert', 'building_education', 'building_health', 'building_other', 'water_sanitation',
                 'irrigation_embankment', 'electricity', 'market_ghat', 'religious_community')
     and t ~ '\m(stud(y|ies)|structure|organi[sz]ational|management|consult\w*|feasibility|assessment|audit\w*|training|capacity|strategy|strategic|master ?plan|planning|policy|technical assistance|advis\w*|specialists?|experts?|individual|staff|personnel|survey|design|supervision|monitoring|evaluation|research|database|software)\M'
     and t !~ '\m(construction|constructing|re-?construction|repair\w*|maintenance|installation|installing|rehabilitation|improvement|widening|excavation|re-?excavation|dredging|cleaning|operation|o ?& ?m|supply|supplying|erection|commissioning|build(ing)?)\M' then
    return 'consultancy_services';
  end if;
  return coalesce(cat, 'other');
end $$;

-- A numbered list of works ("01.Estimate for BFS Road … 02.RCC Road … 03.Construction of gate at
-- … School … 05.Boundary wall of … mosque") is typed by its most common item, the first item on a
-- tie or when no type has two items, not by a landmark word in one of them (review round 4: Kapasia packages of four roads and
-- a school gate were "school building work"; titles of numbered items with three or more roads,
-- typed other than road: 598 religious, 456 school building). Items "1." "01." "(1)" "1)"; a
-- number with decimals or of three digits is not an item mark. Items typed "other" do not vote.
create or replace function etl.work_type_en(p_title text, p_nature text) returns text
language plpgsql immutable parallel safe as $$
declare
  items text[]; it text; ty text; first_ty text; best text; bestn int := 0; n int; counts jsonb := '{}'::jsonb;
begin
  if coalesce(p_title, '') !~ '^\W*\(?0?1\s*[.)](?![0-9])' then
    return etl.work_type_en1(p_title, p_nature);
  end if;
  items := array(select btrim(x) from regexp_split_to_table(p_title, '(?<![0-9A-Za-z])\(?0?[1-9][0-9]?\s*[.)](?![0-9])') x
                  where length(btrim(x)) >= 8);
  if coalesce(array_length(items, 1), 0) < 2 then
    return etl.work_type_en1(p_title, p_nature);
  end if;
  foreach it in array items loop
    ty := etl.work_type_en1(it, p_nature);
    first_ty := coalesce(first_ty, ty);
    continue when ty = 'other';
    counts := jsonb_set(counts, array[ty], to_jsonb(coalesce((counts ->> ty)::int, 0) + 1));
  end loop;
  -- the most common type when it has two or more items and more than any other; else the first
  for ty, n in select key, value::int from jsonb_each_text(counts) loop
    if n > bestn then best := ty; bestn := n; elsif n = bestn then best := null; end if;
  end loop;
  if best is not null and bestn >= 2 then return best; end if;
  return first_ty;
end $$;

-- Bangla letters with a nukta come both precomposed and as letter + nukta; fold to one form.

-- Bangla titles (portal works, ADP projects) are verb-final: the object is the last keyword.
create or replace function etl.work_type_bn(p_title text) returns text
language plpgsql immutable parallel safe as $$
declare
  t text := etl.bn_fold(coalesce(p_title, ''));
  stems text[][] := array[
    ['ব্রিজ','bridge_culvert'],['ব্রীজ','bridge_culvert'],['সেতু','bridge_culvert'],['কালভার্ট','bridge_culvert'],
    ['কালর্ভাট','bridge_culvert'],['সাঁকো','bridge_culvert'],['সাকো','bridge_culvert'],['বক্স কালভার্ট','bridge_culvert'],
    ['রাস্তা','road'],['সড়ক','road'],['সড়ক','road'],['রোড','road'],['সলিং','road'],['সোলিং','road'],['এইচবিবি','road'],
    ['হেরিং','road'],['কার্পেটিং','road'],['ফুটপাত','road'],['এইচ বিবি','road'],['মহাসড়ক','road'],['মহাসড়ক','road'],
    ['নলকূপ','water_sanitation'],['নলকুপ','water_sanitation'],['টিউবওয়েল','water_sanitation'],['টিউবয়েল','water_sanitation'],
    ['ল্যাট্রিন','water_sanitation'],['লেট্রিন','water_sanitation'],['পায়খানা','water_sanitation'],['শৌচাগার','water_sanitation'],
    ['টয়লেট','water_sanitation'],['ড্রেন','water_sanitation'],['নালা','water_sanitation'],['পয়ঃ','water_sanitation'],
    ['স্যানিটেশন','water_sanitation'],['পানি নিষ্কাশন','water_sanitation'],['পানির','water_sanitation'],['পুকুর','water_sanitation'],
    ['বাঁধ','irrigation_embankment'],['বেড়িবাঁধ','irrigation_embankment'],['খাল','irrigation_embankment'],['সেচ','irrigation_embankment'],
    ['স্লুইস','irrigation_embankment'],['নদী','irrigation_embankment'],
    ['বিদ্যুৎ','electricity'],['বিদ্যুত','electricity'],['সোলার','electricity'],['সৌর','electricity'],['লাইট','electricity'],
    ['বাতি','electricity'],['ট্রান্সফরমার','electricity'],
    ['হাট','market_ghat'],['বাজার','market_ghat'],['ঘাট','market_ghat'],['মার্কেট','market_ghat'],
    ['মসজিদ','religious_community'],['মন্দির','religious_community'],['ঈদগাহ','religious_community'],['ইদগাহ','religious_community'],
    ['কবরস্থান','religious_community'],['গোরস্থান','religious_community'],['শ্মশান','religious_community'],['গির্জা','religious_community'],
    ['প্যাগোডা','religious_community'],['মাজার','religious_community'],['কমিউনিটি','religious_community'],['ক্লাব','religious_community'],
    ['খেলার মাঠ','religious_community'],['শহীদ মিনার','religious_community'],['কবরস্থানের','religious_community'],
    ['স্কুল','building_education'],['বিদ্যালয়','building_education'],['বিদ্যালয়','building_education'],['মাদ্রাসা','building_education'],
    ['মাদরাসা','building_education'],['কলেজ','building_education'],['বিশ্ববিদ্যালয়','building_education'],['বিশ্ববিদ্যালয়','building_education'],
    ['হাসপাতাল','building_health'],['ক্লিনিক','building_health'],['স্বাস্থ্য','building_health'],
    ['ভবন','building_other'],['অফিস','building_other'],['কার্যালয়','building_other'],['কার্যালয়','building_other'],['প্রাচীর','building_other'],
    ['গেইট','building_other'],['গেট','building_other'],['সীমানা','building_other'],['ঘর','building_other'],
    ['চাল','food_relief'],['গম','food_relief'],['খাদ্য','food_relief'],['ত্রাণ','food_relief'],['কম্বল','food_relief'],
    ['ভিজিএফ','food_relief'],['ভিজিডি','food_relief'],
    ['গাড়ি','vehicles_equipment'],['গাড়ী','vehicles_equipment'],['মোটরসাইকেল','vehicles_equipment'],['যন্ত্রপাতি','vehicles_equipment'],
    ['নৌকা','vehicles_equipment'],['কম্পিউটার','it_office_supplies'],['ল্যাপটপ','it_office_supplies'],['প্রিন্টার','it_office_supplies'],
    ['আসবাব','it_office_supplies'],['ফার্নিচার','it_office_supplies'],
    ['বেঞ্চ','it_office_supplies'],['টেবিল','it_office_supplies'],['চেয়ার','it_office_supplies'],
    ['লেট্রিণ','water_sanitation'],['ল্যাট্রিণ','water_sanitation'],['বই','it_office_supplies'],['মোবাইল','it_office_supplies'],['কালবার্ট','bridge_culvert'],['প্রশিক্ষণ','consultancy_services'],['জরিপ','consultancy_services'],
    -- (a research project about a market studies it: third independent check of R1, AP-e9b8d03013dc)
    ['গবেষণা','consultancy_services'],['সমীক্ষা','consultancy_services']];
  w text[]; i int; j int; cat text; c2 text; first_work text; tt text; pass int;
begin
  -- phrases that override the last-keyword rule
  if t ~ '(বৃক্ষরোপ[নণ])' then return 'other'; end if;
  if t ~ etl.bn_fold('(পানি নি[সষ]্কা[শষস]ন|প্র[সস্র]+াব|পানি নিস্কাশন|নলকূপ|নলকুপ|টিউবওয়েল|ল্যাট্রিন|শৌচাগার)') then return 'water_sanitation'; end if;
  if t ~ '(কালভার্ট|ব্রিজ|ব্রীজ|সেতু)' and t !~ '(রাস্তা|সড়ক|সড়ক)[^\s]*\s*(নির্মাণ|নির্মান|পাকা|মেরামত|সংস্কার|উন্নয়ন|উন্নয়ন)' then return 'bridge_culvert'; end if;
  -- A solar panel or a light put up at the end of a line of other work ("… রাস্তা মাটি দ্বারা পুনঃ
  -- নির্মান ও … মসজিদে সোলার প্যানেল স্থাপন", a KABIKHA / TR line) is not the work: when the last
  -- keyword is electricity, the object of the first clause (up to the first verb followed by "ও",
  -- "এবং" or a stop) is taken when it names one (fourth independent check, 9 Dec 2026: such a dirt
  -- road was typed electricity). Not for other pairs: in "X বিদ্যালয় হতে Y পর্যন্ত মাটি ভরাট ও ইট
  -- সলিং" the first clause names only a landmark.
  first_work := substring(t from etl.bn_fold('^(.*?(নির্মাণ|নির্মান|মেরামত|সংস্কার|স্থাপন|ভরাট|খনন|পাকাকরণ|পাকাকরন|িংকরণ|িংকরন|\sকরণ|\sকরন|ঢালাই|বিতরণ|বিতরন))(\s+(ও|এবং)\s+|\s*[।,;]\s*)\S'));
  for pass in 1 .. 2 loop
    exit when pass = 2 and (cat is distinct from 'electricity' or first_work is null);
    tt := case when pass = 1 then t else first_work end;
    w := regexp_split_to_array(btrim(regexp_replace(tt, '[,.;:!?()\[\]{}"''“”‘’/\\|।৷–—_+=*#-]+', ' ', 'g')), '\s+');
    i := coalesce(array_length(w, 1), 0);
    c2 := null;
    while i >= 1 and c2 is null loop
      for j in 1 .. array_length(stems, 1) loop
        -- "হাট" and "ঘাট" only as words (হাটে, হাটবাজার), not inside a place's name: "এলেঙ্গা-
        -- হাটিকামরুল-রংপুর মহাসড়ক" (review round 8), "ঘাটাইল", "হাটহাজারী"
        if stems[j][1] in ('হাট', 'ঘাট') and w[i] !~ ('^' || stems[j][1] || '(ের|ে|বাজার|সমূহ|সমূহের|গুলো|গুলোর)?$') then continue; end if;
        -- (a laboratory, গবেষণাগার, is a building, not research)
        if stems[j][1] = 'গবেষণা' and (w[i] ~ ('^' || etl.bn_fold('গবেষণাগার')) or (i > 1 and w[i-1] ~ ('^' || etl.bn_fold('গবেষণাগার')))) then continue; end if;
        if position(etl.bn_fold(stems[j][1]) in w[i]) = 1
           or (i > 1 and position(etl.bn_fold(stems[j][1]) in (w[i-1] || ' ' || w[i])) = 1) then
          c2 := stems[j][2]; exit;
        end if;
      end loop;
      i := i - 1;
    end loop;
    if pass = 1 then cat := c2;
    elsif c2 is not null and c2 <> 'electricity' then cat := c2; t := first_work;
    end if;
  end loop;
  -- CC casting / carpeting with no object named is a village road ("… হইতে … পর্যন্ত সিসি ঢালাই")
  if cat is null and t ~ '(সিসি|সি\.সি|ঢালাই|কার্পেটিং|এইচবিবি|হেরিং)' then cat := 'road'; end if;
  if cat in ('building_education', 'building_health', 'building_other', 'religious_community', 'market_ghat')
     and t ~ '(মেরামত|সংস্কার|রক্ষণাবেক্ষণ)' then
    return 'repair_maintenance';
  end if;
  if cat is null and t ~ '(মেরামত|সংস্কার|রক্ষণাবেক্ষণ)' then return 'repair_maintenance'; end if;
  return coalesce(cat, 'other');
end $$;

create or replace function etl.work_type(p_title text, p_nature text) returns text
language sql immutable parallel safe as $$
  select case
    when p_title is null or btrim(p_title) = '' then 'other'
    when p_title ~ '[ঀ-৿]' then etl.work_type_bn(p_title)
    else etl.work_type_en(p_title, p_nature) end
$$;

-- ------------------------------------------------------------------------------------------
-- Labels (the same words as src/lib/i18n/glossary.ts) and the headline phrase per work type.

create or replace function etl.work_type_phrase(wt text, lang text, nature text default null) returns text
language sql immutable parallel safe as $$
  select case lang when 'bn' then case wt
      when 'road' then 'রাস্তার কাজ'  -- the glossary's word (review round 4: chip 'রাস্তা', headline 'সড়কের কাজ')
      when 'bridge_culvert' then 'সেতু বা কালভার্টের কাজ'
      when 'building_education' then 'শিক্ষা প্রতিষ্ঠানের ভবনের কাজ'
      when 'building_health' then 'স্বাস্থ্য ভবনের কাজ'
      when 'building_other' then 'ভবনের কাজ'
      when 'water_sanitation' then 'পানি ও পয়ঃনিষ্কাশনের কাজ'
      when 'irrigation_embankment' then 'সেচ বা বাঁধের কাজ'
      when 'electricity' then 'বিদ্যুতের কাজ'
      when 'market_ghat' then 'হাট-বাজার বা ঘাটের কাজ'
      when 'religious_community' then 'ধর্মীয় বা সামাজিক স্থাপনার কাজ'
      when 'vehicles_equipment' then 'যানবাহন ও যন্ত্রপাতি কেনা'
      when 'medical_supplies' then 'ওষুধ ও চিকিৎসা সামগ্রী কেনা'
      when 'it_office_supplies' then 'কম্পিউটার ও অফিস সামগ্রী কেনা'
      when 'food_relief' then 'খাদ্য ও ত্রাণ সামগ্রী'
      when 'repair_maintenance' then 'মেরামত ও রক্ষণাবেক্ষণের কাজ'
      when 'consultancy_services' then 'পরামর্শ ও সেবার কাজ'
      else case when lower(coalesce(nature, '')) like 'goods%' then 'সরকারি কেনাকাটা' else 'সরকারি কাজ' end end
    else case wt
      when 'road' then 'Road work'
      when 'bridge_culvert' then 'Bridge or culvert work'
      when 'building_education' then 'School or college building work'
      when 'building_health' then 'Health building work'
      when 'building_other' then 'Building work'
      when 'water_sanitation' then 'Water and sanitation work'
      when 'irrigation_embankment' then 'Irrigation or embankment work'
      when 'electricity' then 'Electricity work'
      when 'market_ghat' then 'Market or ghat work'
      when 'religious_community' then 'Work on a religious or community place'
      when 'vehicles_equipment' then 'Purchase of vehicles and equipment'
      when 'medical_supplies' then 'Purchase of medicine and medical supplies'
      when 'it_office_supplies' then 'Purchase of computers and office supplies'
      when 'food_relief' then 'Food and relief supplies'
      when 'repair_maintenance' then 'Repair and maintenance'
      when 'consultancy_services' then 'Consultancy and services'
      else case when lower(coalesce(nature, '')) like 'goods%' then 'Government purchase' else 'Government work' end end
  end
$$;

-- "in <place>" in each language for a place of a given tier. Pourashava and city-corporation names
-- already end in their tier word; unions and upazilas do not.
-- English writes the tier word as the app's place names do ("Kapasia Upazila", review round 6:
-- headlines said "in Kapasia upazila" beside "Kapasia Upazila" on the same screen).
-- Review round 8: the names a text gives as an upazila's ("X Upazila", "Upazila: X", "X উপজেলা"),
-- dm_norm'd, as written and as their first and last word, for looking up in place_alias:
-- "… under Dohar Upazila of Dhaka District" -> "under dohar", "under", "dohar". The word says
-- upazila, so the caller reads the name as the upazila's even where a pourashava shares it. The
-- last name of a list ("Bakerganj, …, Nalchity Upazila", "Lama & Alikadam upazila") is not taken:
-- the work is in all of them.
create or replace function etl.upazila_phrases(t text) returns setof text
language sql immutable parallel safe as $$
  with m as (
    select x[1] as lead, x[2] as s
      from regexp_matches(t, '(^|[^A-Za-z.''-]*?)([A-Za-z][A-Za-z.''-]*(?:\s+[A-Za-z][A-Za-z.''-]*)?)\s+(?:upa?z[ie]ll?a|upazial|upozila|upojila)s?\M', 'gi') x
    union all
    select '', (regexp_matches(t, '\m(?:upa?z[ie]ll?a|upozila)\s*[:–-]\s*([A-Za-z][A-Za-z.''-]*(?:\s+[A-Za-z][A-Za-z.''-]*)?)', 'gi'))[1]
    union all
    select x[1], x[2] from regexp_matches(t, '(^|[^ঀ-৿]*?)([ঀ-৿]+(?:\s+[ঀ-৿]+)?)\s+উপজেলা', 'g') x
    union all
    select '', (regexp_matches(t, 'উপজেলা\s*[:ঃ–-]\s*([ঀ-৿]+(?:\s+[ঀ-৿]+)?)', 'g'))[1]
  )
  select distinct x.n
    from m, lateral (select public.dm_norm(m.s) as n
                     union all select split_part(public.dm_norm(m.s), ' ', 1)
                     union all select regexp_replace(public.dm_norm(m.s), '^.* ', '')) x
   where x.n <> ''
     and m.lead !~ '[,&]\s*$' and m.s !~* '^(and|or)\s' and m.s !~ '^ও\s'
$$;

-- The districts a text names as such ("of Dhaka District", "Dhaka Dist", "Narail Zilla", "নড়াইল
-- জেলার"), dm_norm'd, as written and as their last word.
create or replace function etl.district_phrases(t text) returns setof text
language sql immutable parallel safe as $$
  with m as (
    select (regexp_matches(t, '([A-Za-z][A-Za-z.''-]*(?:\s+[A-Za-z][A-Za-z.''-]*)?)\s+(?:district|dist|zilla|zila|distric)\M', 'gi'))[1] as s
    union all
    select (regexp_matches(t, '\m(?:district|dist|zilla|zila)\s*[:–-]\s*([A-Za-z][A-Za-z.''-]*(?:\s+[A-Za-z][A-Za-z.''-]*)?)', 'gi'))[1]
    union all
    select (regexp_matches(t, '([ঀ-৿]+)\s+জেলা', 'g'))[1]
  )
  select distinct x.n
    from m, lateral (select public.dm_norm(m.s) as n union all select regexp_replace(public.dm_norm(m.s), '^.* ', '')
                     union all select split_part(public.dm_norm(m.s), ' ', 1)) x
   where x.n <> ''
$$;

create or replace function etl.place_phrase(tier text, name_bn text, name_en text, lang text) returns text
language sql immutable parallel safe as $$
  select case lang
    when 'bn' then case tier
      when 'union' then name_bn || ' ইউনিয়নে'
      -- (two upazilas carry the word in their Bangla name, "ডোমার উপজেলা": not "ডোমার উপজেলা উপজেলায়")
      when 'upazila' then regexp_replace(name_bn, '\s*উপজেলা$', '') || ' উপজেলায়'
      when 'district' then name_bn || ' জেলায়'
      when 'pourashava' then case when name_bn ~ 'পৌরসভা$' then name_bn || 'য়' else name_bn || ' পৌরসভায়' end
      when 'city_corporation' then case when name_bn ~ 'কর্পোরেশন$' then name_bn || 'ে' else name_bn || ' সিটি কর্পোরেশনে' end
      when 'division' then name_bn || ' বিভাগে'
    end
    else case tier
      when 'union' then 'in ' || case when name_en ~* '\munion$' then name_en else name_en || ' Union' end
      when 'upazila' then 'in ' || name_en || ' Upazila'
      when 'district' then 'in ' || name_en || ' District'
      when 'pourashava' then 'in ' || case when name_en ~* '(pourashava|paurashava|pourasabha|municipality)$' then name_en else name_en || ' Pourashava' end
      when 'city_corporation' then 'in ' || case when name_en ~* 'city corporation$' then name_en else name_en || ' City Corporation' end
      when 'division' then 'in ' || name_en || ' Division'
    end
  end
$$;

-- Two words that are one place name spelt two ways (normalised by dm_norm): Mokamtola / Mokamtala,
-- Shajadapur / Shahjadapur, Kornibari / Karnibari, Lowrence / Lawrence, Dawoabari / Daoabari. Used
-- only among the few unions of one upazila (50_work.sql), where two names this close are one name.
-- A common last word of names ("Ram Nagar", "Kazir Hat") is not a name on its own: only exactly.
create or replace function etl.same_name_word(a text, b text) returns boolean
language sql immutable parallel safe as $$
  select a = b
      or (a || ' ' || b) !~ '\m(n[ao]g[ao]r|para|gram|bazar|bazaar|hat|ganj|pur|t[ao]la|kandi|dia|char)\M'
         and (left(a, 5) = left(b, 5)
              or (length(a) >= 5 and length(b) >= 5
                  and (public.levenshtein(a, b) <= 1 or public.similarity(a, b) >= 0.5)))
$$;

create or replace function etl.bn_digits(t text) returns text
language sql immutable parallel safe as $$ select translate(t, '0123456789', '০১২৩৪৫৬৭৮৯') $$;

-- Plain headline: work type + most precise place. n_more = how many other places the work has
-- ("Road work in Kapasia and 2 other upazilas"); tier 'place' when they are of other tiers than
-- the first ("Government purchase in Chandaikona and 3 other places", 50_work.sql).
create or replace function etl.headline(wt text, nature text, tier text, name_bn text, name_en text,
                                        n_more int, lang text) returns text
language sql immutable parallel safe as $$
  select case
    when tier is null then etl.work_type_phrase(wt, lang, nature)
    when lang = 'bn' then
      case when coalesce(n_more, 0) > 0
        then regexp_replace(name_bn, '\s*উপজেলা$', '') || ' ও আরও ' || etl.bn_digits(n_more::text) || 'টি ' ||
             case tier when 'union' then 'ইউনিয়নে' when 'upazila' then 'উপজেলায়' when 'district' then 'জেলায়'
                       else 'জায়গায়' end
        else etl.place_phrase(tier, name_bn, name_en, 'bn') end
      || ' ' || etl.work_type_phrase(wt, 'bn', nature)
    else etl.work_type_phrase(wt, 'en', nature) || ' ' ||
      case when coalesce(n_more, 0) > 0
        then 'in ' || name_en || ' and ' || n_more::text || ' other ' ||
             case tier when 'union' then 'union' when 'upazila' then 'upazila' when 'district' then 'district'
                       else 'place' end || case when n_more > 1 then 's' else '' end
        else etl.place_phrase(tier, name_bn, name_en, 'en') end
  end
$$;

-- ------------------------------------------------------------------------------------------
-- Location engine, methods 0-2 (docs/LOCATE.md: typed coordinates, cited LGED road IDs,
-- purchases). Pure rules; the build reads app.loc_gate and produces rows only for a method whose
-- gate is on.

-- Method 0. Coordinates typed in a record's text, read by DeshMap (the warehouse misses "Latitude :"
-- with a space, misspelt labels, run-together labels, degree signs, DMS and titles with several
-- pairs). One row per pair, in text order, duplicates once:
--   lat, lon  decimal degrees (DMS converted; a swapped pair is given the right way round)
--   form      label | hemisphere ("23.57N", "N 24.6") | dms | bare_pair ("(22.30688,89.98986)",
--             "GPS x, y", "Lat/Long: x, y") | swapped (latitude and longitude typed the other way)
--   in_bd     the pair lies in Bangladesh's box (lat 20.5-26.7, lon 88.0-92.7); a pair outside it
--             is returned so callers can count it, and is never a pin
-- Never returned: DMS with minutes or seconds of 60 or more ("22°68'85.792""), a lone number, a
-- latitude with no longitude next to it. Read: Bangla digits, অক্ষাংশ / দ্রাঘিমাংশ, "Latitude :",
-- "Lattitude", "Latiude", "Logitude", "Longtitude", "Lantitude", "Late", "Lat", "Long", "Lon", "Log",
-- "Lng", separators ":" ";" "=" "-" or none, a space after the decimal point ("90. 988044").
-- Refused: a number broken inside its decimals by a space or a second point ("23.8 9656",
-- "24.14.08"); the pair it belongs to is not returned.
-- Tested by etl/build/test_rules.sql and scored on fixtures/typed_gps_labels.tsv
-- (etl/build/test_locate_fixtures.sh).
create or replace function etl.typed_coords(t text)
returns table (seq int, lat numeric, lon numeric, form text, in_bd bool)
language plpgsql immutable parallel safe as $$
declare
  num_re constant text := '(?<![0-9.])\d{2,3}(?:\s*°\s*\d{1,2}(?:\.\d+)?\s*''\s*(?:\d{1,2}(?:\.\d+)?\s*"?)?|\.\d+)(?![0-9])(?:\s*°)?(?:\s*[ne](?![a-z]))?';
  s text; pos int; tok text; pre text; m text[]; i int := 0; n int := 0;
  kinds text[] := '{}'; vals numeric[] := '{}'; ok bool[] := '{}'; dms bool[] := '{}'; hemi bool[] := '{}';
  decs int[] := '{}'; starts int[] := '{}'; ends int[] := '{}';
  k text; v numeric; d text[]; a int; b int; j int; gap text; la numeric; lo numeric; f text;
  seen text[] := '{}'; key text; after text;
begin
  if t is null or t !~* '(lat|lon|lng|log|gps|°|º|অক্ষাংশ|দ্রাঘিমা|\d\.\d{4,}\s*[,;/]\s*\d|\m[ne]\s*[:.-]?\s*[0-9০-৯]{2}[.]|[0-9০-৯][.][0-9০-৯]+\s*[ne]\M)' then return; end if;
  s := lower(translate(t, '০১২৩৪৫৬৭৮৯', '0123456789'));
  s := replace(replace(s, 'অক্ষাংশ', ' lat '), 'দ্রাঘিমাংশ', ' lon ');
  s := replace(s, 'দ্রাঘিমা', ' lon ');
  s := translate(s, 'º˚′’‘`″“”', '°°''''''''"""');
  s := replace(s, '''''', '"');
  -- "90. 988044": a space typed after the decimal point
  s := regexp_replace(s, '(?<![0-9.])(\d{2,3})\.\s(\d{3,})', '\1.\2', 'g');
  -- one label for both numbers: "Lat/Long: x, y", "Latitude & Longitude - x, y"
  s := regexp_replace(s, 'lat[a-z]*\s*(?:/|,|&|and|or|-)\s*(?:lon[a-z]*|lng|log[a-z]*)', ' latlon ', 'g');
  loop
    i := i + 1;
    exit when i > 80;
    pos := regexp_instr(s, num_re, 1, i);
    exit when pos = 0;
    tok := regexp_substr(s, num_re, 1, i);
    pre := substr(s, greatest(1, pos - 24), pos - greatest(1, pos - 24));
    m := regexp_match(pre, '(latlon|lat[a-z]*|lant[a-z]*|lon[a-z]*|lng|log[a-z]*|gps|coordinates?)[^a-z0-9]{0,4}$');
    if m is not null then
      k := case when m[1] = 'latlon' or m[1] ~ '^(gps|coord)' then 'pair' when m[1] ~ '^la' then 'lat' else 'lon' end;
    elsif tok ~ 'n$' or pre ~ '(^|[^a-z])n[\s:.-]{0,2}$' then k := 'lat';
    elsif tok ~ 'e$' or pre ~ '(^|[^a-z])e[\s:.-]{0,2}$' then k := 'lon';
    else k := 'none';
    end if;
    d := regexp_match(tok, '^(\d{2,3})\s*°\s*(\d{1,2}(?:\.\d+)?)\s*''\s*(?:(\d{1,2}(?:\.\d+)?))?');
    n := n + 1;
    if d is not null then
      v := d[1]::numeric + d[2]::numeric / 60 + coalesce(d[3]::numeric, 0) / 3600;
      ok := ok || (d[2]::numeric < 60 and coalesce(d[3]::numeric, 0) < 60);
      dms := dms || true; decs := decs || 9;
    else
      v := (regexp_match(tok, '^(\d{2,3}\.\d+)'))[1]::numeric;
      decs := decs || length((regexp_match(tok, '^\d{2,3}\.(\d+)'))[1]);
      -- A number broken inside its decimals is refused, not cut short: "23.8 9656", "89.1 76697",
      -- "24.14.08", "89.89.912556" (cut, they were pins up to 11 km from the place the record
      -- means). Which digits belong where is a guess, so the pair is not read at all. Still read:
      -- a trailing ".00" after four or more decimals ("24.292993.00"), a next coordinate
      -- ("22.9721 23.0285"), a length ("90.1234 50 m").
      after := substr(s, pos + length((regexp_match(tok, '^(\d{2,3}\.\d+)'))[1]));
      ok := ok || not (
           (after ~ '^\.\d' and not (decs[array_length(decs, 1)] >= 4 and after ~ '^\.0+(?![0-9])'))
        or (after ~ '^\s+\d{2,}'
            and after !~ '^\s+\d{2,3}\s*[.°]'
            and after !~ '^\s+\d+\s*(m|km|mtr|meters?|metres?|rm|rmt|ft|feet|nos?|sq|decimals?|acres?|%)(?![a-z])'));
      dms := dms || false;
    end if;
    kinds := kinds || k; vals := vals || v;
    hemi := hemi || (tok ~ '[ne]$' or (m is null and k <> 'none'));
    starts := starts || pos; ends := ends || (pos + length(tok));
  end loop;

  j := 1; seq := 0;
  while j < n loop
    a := j; b := j + 1; f := null;
    gap := substr(s, ends[a], starts[b] - ends[a]);
    if kinds[a] = 'lat' and kinds[b] = 'lon' and length(gap) <= 40 then f := 'label';
    elsif kinds[a] = 'lon' and kinds[b] = 'lat' and length(gap) <= 40 then f := 'label'; a := j + 1; b := j;
    elsif kinds[a] in ('lat', 'pair') and kinds[b] = 'none' and gap ~ '^\s*[,;/&]?\s*$' then
      f := case when kinds[a] = 'pair' then 'bare_pair' else 'label' end;
    elsif kinds[a] = 'none' and kinds[b] = 'none' and gap ~ '^\s*[,;/]\s*$' and not dms[a] and not dms[b]
          and decs[a] >= 4 and decs[b] >= 4
          and ((vals[a] between 20.5 and 26.7 and vals[b] between 88.0 and 92.7)
               or (vals[b] between 20.5 and 26.7 and vals[a] between 88.0 and 92.7)) then f := 'bare_pair';
    end if;
    if f is null then j := j + 1; continue; end if;
    j := j + 2;
    continue when not (ok[a] and ok[b]);
    la := vals[a]; lo := vals[b];
    if dms[a] or dms[b] then f := 'dms'; elsif f = 'label' and (hemi[a] or hemi[b]) then f := 'hemisphere'; end if;
    if la between 20.5 and 26.7 and lo between 88.0 and 92.7 then in_bd := true;
    elsif lo between 20.5 and 26.7 and la between 88.0 and 92.7 then
      in_bd := true; f := 'swapped'; la := vals[b]; lo := vals[a];
    else in_bd := false;
    end if;
    key := round(la, 6)::text || ',' || round(lo, 6)::text;
    continue when key = any (seen);
    seen := seen || key;
    seq := seq + 1; lat := la; lon := lo; form := f;
    return next;
  end loop;
end $$;

-- Method 1. The LGED road codes a text cites: a 9-digit number after "Road ID", "Road Id No", "ID
-- No", "ID", "Road Code", "Rod ID", "রোড আইডি" (with ":", "-", "#", ".", "=" or a bracket between),
-- and the 9-digit numbers listed right after it ("Road ID: 413453012, 413453015 & 413453020").
-- In text order, each once. A 9-digit number with no such word is not read (an e-GP id has 6-7
-- digits, a phone number 11, a package code 16). The first five digits are the road's division,
-- district and upazila (docs/LOCATE.md, method 1); 36_locate.sql checks them against the record.
create or replace function etl.road_ids(t text) returns table (seq int, road_code text)
language sql immutable parallel safe as $$
  with s as (select translate(coalesce(t, ''), '০১২৩৪৫৬৭৮৯', '0123456789') as s),
  hit as (
    select l.o, c.p, c.cm[1] as c
      from s, regexp_matches(s.s,
             '(?:(?:road|rod|rode|rd)\.?\s*(?:ids?|codes?|no)|\mids?|(?<=[a-z])id(?=\s*(?:no|[:#.-]))|রোড\s*আইডি|আইডি)\.?\s*(?:no\.?|number|nong|#)?\s*[:#.=\-–]*\s*[\[(]?\s*'
             || '((?<![0-9])\d{9}(?![0-9])(?:\s*(?:,|&|/|;|and|ও)\s*\d{9}(?![0-9]))*)', 'gi') with ordinality l(m, o),
           regexp_matches(l.m[1], '\d{9}', 'g') with ordinality c(cm, p)
    union all
    -- a road's title with its chainage and a lone 9-digit number starting 1-6 (LGED's division
    -- digit): "… Road at Ch 470m Fatikchari 415334108", "[188502013]", "247122005- Improvement of …
    -- road"; not a school code, an EIIN or a memo number
    select 1000 + l.o, 1, l.m[1]
      from s, regexp_matches(s.s, '(?<![0-9])([1-6]\d{8})(?![0-9])', 'g') with ordinality l(m, o)
     where s.s ~* '\m(road|rd)\M' and s.s ~* '\mch(ainage)?\M'
       and s.s !~* ('(school|code|eiin|memo|sl|serial|tk|taka|phone|mobile|cell)\W{0,6}' || l.m[1])
  )
  select (row_number() over (order by min(o * 1000 + p)))::int, c from hit group by c
$$;

-- The pieces of the road-name check that the road-name link (etl.road_ends) shares with it, one
-- definition each so the two rules cannot drift apart: the words that say what kind of place an end
-- is rather than which one (road, GC, UP office, bazar, hat, R&H, school …), matched on dm_norm'd text;
-- where a road's name splits into its ends ("-", " to ", " via ", brackets, "/", ",").
create or replace function etl.road_generic_re() returns text
language sql immutable parallel safe as $$
  select '\m(road|rd|roads|g ?c|growth|cent(er|re)|u ?p|union|office|parisad|parishad|bajar|bazar|bajr|hat|hatt?|haat|mor|more|r ?h|r ?and ?h|r ?n ?h|rhd|lged|uzr|uz|u ?j|zr|hq|h ?q|headquarters?|upazila|upojila|ujila|bilage|village|vill|pacca|paka|paka|kacha|katcha|school|pri|pry|primary|gpbs|gps|rgps|govt|gov|sarkari|high|madrasa|madrasha|madrasah|masjid|mosque|bridge|briij|ghat|feri|ferry|embt|embankment|bandh|bad|link|bia|the|of|and|from|at|near|nr|house|h ?o|bari|bus|stand|highway|nhw|n ?h ?w|national|district|sadar|chowrasta|chourasta|khal|canal|river|nodi|nadi|launch|sluice|gate|east|west|north|south|purba|paschim|uttar|dakkhin|dakhin|new|old|no|ward|point|junction|culvert|dam|bandh|end|start|from|ch|km|m)\M'
$$;
create or replace function etl.road_end_sep_re() returns text
language sql immutable parallel safe as $$ select '\s+(to|via|bia)\s+|[-–()/,]' $$;

-- Does LGED's road map name the road the record names? (independent check of L1, 10 Dec 2026: the
-- code-to-line link of the warehouse's LGED segment table is unreliable; of 40 drawn lines whose map
-- road has a name, 8 named the road the title names: "Jamtoli - Bamihal-Ranirhat Road" against
-- the map's "Jamtoli-Bamihal-Ranir hat", while "Milon Bazar R & H-Katiherhat GC" was drawn as
-- "Pirganj hat G.C (Chowrasta)-Polly Biddut More"). The map's name is split at its ends ("-",
-- " to ", " via ", brackets); each end keeps its own words (not road, GC, UP office, bazar, hat,
-- R&H, school …); an end is in the text when its words run together are in the text run together
-- ("Ranir hat" = "Ranirhat") or each word is a word of the text, one letter off for five letters
-- or more. Agrees: at least two ends found, or the one end of a one-end name. null: the map's
-- road has no name (nothing to check). Tests: test_rules.sql.
create or replace function etl.road_name_agrees(road_name text, t text) returns bool
language sql immutable parallel safe as $$
  with g as (
    select etl.road_generic_re() as gw
  ), n as (
    select public.dm_norm(coalesce(t, '')) as tx,
           regexp_split_to_array(regexp_replace(coalesce(road_name, ''), etl.road_end_sep_re(), '|', 'gi'), '\|') as raw
  ), ends as (
    select e.i, array_remove(regexp_split_to_array(btrim(regexp_replace(regexp_replace(coalesce(public.dm_norm(e.p), ''), g.gw, ' ', 'g'), '\m\d+\M', ' ', 'g')), '\s+'), '') as w
      from n, g, unnest(n.raw) with ordinality e(p, i)
  ), keyed as (
    select i, w from ends where cardinality(w) > 0 and length(array_to_string(w, '')) >= 4
  ), hit as (
    select k.i,
           position(array_to_string(k.w, '') in replace(n.tx, ' ', '')) > 0
           or not exists (select 1 from unnest(k.w) x(word)
                           where not exists (select 1 from unnest(string_to_array(n.tx, ' ')) y(tw)
                                              where y.tw = x.word
                                                 or (length(x.word) >= 5 and abs(length(y.tw) - length(x.word)) <= 1
                                                     and public.levenshtein(y.tw, x.word) <= 1))) as found
      from keyed k, n
  )
  select case when coalesce(btrim(road_name), '') = '' then null
              when (select count(*) from keyed) = 0 then null
              else (select count(*) filter (where found) from hit) >= least(2, (select count(*) from keyed)) end
$$;

-- A title's item marks ("(a)", "a)", "(iii)", "1.", "01.", "(2)", "3)"; not a road's "(K)"), shared by
-- etl.road_item_text and etl.road_ends_one_item: where the title splits, what starts an item, what
-- starts the first item.
create or replace function etl.title_item_split_re() returns text
language sql immutable parallel safe as $$
  select '(?=\(\s*(?:[a-zA-Z]|[ivxIVX]{1,4}|0?[1-9][0-9]?)\s*\)|(?<![0-9A-Za-z(])[a-zA-Z]\)\s|(?<![0-9A-Za-z.,])0?[1-9][0-9]?\s*[.)]\s)'
$$;
create or replace function etl.title_item_mark_re() returns text
language sql immutable parallel safe as $$
  select '^\s*(\(\s*(?:[a-zA-Z]|[ivxIVX]{1,4}|0?[1-9][0-9]?)\s*\)|[a-zA-Z]\)|0?[1-9][0-9]?\s*[.)])'
$$;
create or replace function etl.title_item_first_re() returns text
language sql immutable parallel safe as $$ select '^\s*(\(\s*(a|i|0?1)\s*\)|(a|0?1)\s*[.)])' $$;

-- Items written with a bare mark: "1 Rehabilitation of X road … SAPAHAR2 Rehabilitation of Y road …",
-- "a Periodic Maintenance of … b Periodic Maintenance of …", "A. Improvement of … B. Improvement of …"
-- (card B5b: C-691469 was read as one item, so item 2's road passed the name check for item 1's
-- code). A bare number or letter is a mark only right before a work's first word (Rehabilitation,
-- Construction, Improvement, Maintenance …), so "2 culverts", "Block-A" and an initial ("A. Karim
-- Road") are none; a number may follow letters ("SAPAHAR2 Rehabilitation": titles run the place
-- into the next item), a letter digits ("…164285073b Construction"). A letter may also be "A)" run
-- into the work ("A)Periodic Maintenance … B)Periodic …") or stand before the item's code ("a.
-- 287825162 - Improvement of … b. 287825035 - Improvement of …"); not after "&" ("R&H)"). A number
-- may be "1.Construction" run into the work, and either may follow "Part" ("Part-1: Improvement …
-- Part-2: …", "Part-A: …", "Part- . A Improvement …"). Read case-insensitively.
-- etl.road_item_text only: etl.road_ends_one_item (method 9) keeps the marks it was measured with.
create or replace function etl.title_item_work_re() returns text
language sql immutable parallel safe as $$
  select '(?:re-?)?(?:constr|impr|imrp|rehab|repair|mainten|develop|upgrad|widen|periodic|routine|emergency|renovat|carpet)'
$$;
create or replace function etl.title_item_bare_split_re() returns text
language sql immutable parallel safe as $$
  select '(?=(?:(?<![a-z])part\s*[-–]?\s*\.?\s*(?:0?[1-9][0-9]?|[a-h])\s*[:.)]?\s*|(?<![0-9.,])0?[1-9][0-9]?(?:\s*[.)]\s*|\s+)|(?<![a-z&])[a-h](?:\)\s*|\.?\s+))(?:[1-9][0-9]{8}\s*[-–:]?\s*)?' || etl.title_item_work_re() || ')'
$$;
create or replace function etl.title_item_bare_mark_re() returns text
language sql immutable parallel safe as $$
  select '^\s*(?:part\s*[-–]?\s*\.?\s*(?:0?[1-9][0-9]?|[a-h])\s*[:.)]?\s*|0?[1-9][0-9]?(?:\s*[.)]\s*|\s+)|[a-h](?:\)\s*|\.?\s+))(?:[1-9][0-9]{8}\s*[-–:]?\s*)?' || etl.title_item_work_re()
$$;
create or replace function etl.title_item_bare_first_re() returns text
language sql immutable parallel safe as $$
  select '^\s*(?:part\s*[-–]?\s*\.?\s*(?:0?1|a)\s*[:.)]?\s*|0?1(?:\s*[.)]\s*|\s+)|a(?:\)\s*|\.?\s+))(?:[1-9][0-9]{8}\s*[-–:]?\s*)?' || etl.title_item_work_re()
$$;

-- The part of a text about one road code: a title that lists several items ("(a) Improvement of
-- X road … (ID-127775006) … (b) … (d) Improvement of North … road … (ID-127774005)") is cut at its
-- item marks - "(a)", "a)", "(iii)", "1.", "01.", "(2)", "3)", and the bare marks above ("1 Rehabilitation",
-- "b Periodic", "A. Improvement") - and what comes before the first
-- item (the heading, which may name the road all items are on) is returned with the items that
-- cite the code (third independent check of L1, 11 Dec 2026: a code whose LGED name is item (c)'s
-- road passed the name check on item (d) because the whole title was read). The whole text is
-- returned when it has fewer than two items or no first item ("(a)", "1", "(i)": a road's "(K)" or
-- "(S)" is part of its name), when no item cites the code, and when an item citing it is "on the
-- same road" as another or names no road itself. Used before etl.road_name_agrees.
create or replace function etl.road_item_text(t text, code text) returns text
language sql immutable parallel safe as $$
  with p as (
    select x, n from regexp_split_to_table(coalesce(t, ''),
                                           '(?:' || etl.title_item_split_re() || '|' || etl.title_item_bare_split_re() || ')', 'i')
      with ordinality q(x, n)
  ), marked as (
    select x, n, x ~ etl.title_item_mark_re() or x ~* etl.title_item_bare_mark_re() as item,
           x ~ ('(?<![0-9])' || code || '(?![0-9])') as cites
      from p
  )
  select case
    when coalesce(code, '') !~ '^[0-9]{4,}$' or (select count(*) from marked where item) < 2
         or not exists (select 1 from marked where item and (x ~* etl.title_item_first_re() or x ~* etl.title_item_bare_first_re()))
         or not exists (select 1 from marked where item and cites)
         or exists (select 1 from marked where item and cites and x ~* '\m(same|said|this|that)\s+(road|rd|raod)\M')
         -- (an item that names no road of its own - "b) Construction of 3 culverts … (Road ID …)" -
         -- is on the road the heading or another item names)
         or exists (select 1 from marked where item and cites and x !~* '[a-z]{3,}\.?\s*[-–]?\s*(road|rd|raod|sarak)\M') then t
    else (select string_agg(x, ' . ' order by n) from marked where not item or cites) end
$$;

-- Whether etl.road_item_text found the item about the code: true when the items were cut, or when
-- the text is one item (fewer than two marks) citing one road code; false when it lists items and the
-- whole text came back (no first item, no item citing the code, or the citing item names no road of
-- its own: "A) … (Mithapukur Part) road … ID No-185583044 B) Improvement of Bangni UP Office … road"),
-- and false when the whole text came back and cites two codes or more (items under marks no rule reads,
-- "A.i … ID No. 475074090 … E.i … ID No. 475075322", or glued ones, "…ID 110204065bMaintenance of …":
-- which road is the code's cannot be told). Method 1's renumbered codes (card B5b) need it: there the
-- road's name alone decides, and on the whole text a road named by another item agrees. road_cited
-- does not: there the code itself is the road's.
create or replace function etl.road_item_clear(t text, code text) returns boolean
language sql immutable parallel safe as $$
  select etl.road_item_text(t, code) is distinct from coalesce(t, '')
         or ((select count(*) from regexp_split_to_table(coalesce(t, ''),
                                                         '(?:' || etl.title_item_split_re() || '|' || etl.title_item_bare_split_re() || ')', 'i') q(x)
               where x ~ etl.title_item_mark_re() or x ~* etl.title_item_bare_mark_re()) < 2
             and (select count(distinct r.road_code) from etl.road_ids(t) r) < 2)
$$;

-- The road-name link (card 1a, 20 Dec 2026; docs/LOCATE.md method 9 "road_named"): codes typed in
-- titles are unreliable (method 1), so a title is tied to an LGED road of its upazila only by the
-- road's name. A road's name is read as its ends ("Dharla bridge-Awliarhat G.C. Rd." → "dharla",
-- "awliarhat"): split as etl.road_name_agrees splits it, each end dm_norm'd, the shared generic words
-- and bare numbers taken out, and what is left run together (titles write "Ranir hat" and
-- "Ranirhat"). An end shorter than five letters says too little to be looked for as a substring.
-- Taken out here and not in etl.road_name_agrees (whose answers decide the lines drawn today and must
-- not change without their own measurement): "GC R", "GCC R" and "zila" (generic in road names),
-- "para" (a neighbourhood: "Uttar para" names no place on its own, "Kumar para" keeps "kumar"), the
-- words of the shared list as dm_norm spells them, which the shared list misses ("school" is "schul",
-- "office" "ofice", "mosque" "moskue", "primary", "govt", "UZR", "upazila", "river", "uttar", "culvert",
-- "highway"), and one-letter words (initials: "P. School", "R. C. C.", "K"), which would join an end's
-- key to a letter the title does not write next to it. Empty for an unnamed road. etl.road_end_key is
-- one part's end; etl.road_ends the name's ends of five letters or more.
-- A part that names a union, a ward or a pourashava ("Salmara U.P", "Kurigram Pourashava", "ইউপি")
-- is no end at all (K1 review, 23 Dec 2026): stripping "UP" left "salmara", which is rare among the
-- upazila's titles (a union's name is in some, not 3%), so a title naming the union and a village
-- linked the road "Salmara U.P-Nayer hat via Buraburi hat" (1 wrong in 20 drawn). Whole words of
-- dm_norm's spelling only ("Edwardpur" keeps its end); Bangla in either spelling of য়.
-- Unless the part names the union's office building (card K1b, 23 Dec 2026): "Noapara UP office",
-- "Kalikapur Union Parishad", "… UP Complex", "ইউপি অফিস" is a point on the road that LGED names
-- roads by ("Noapara UP office to Bhimpur GC road"), not an area; the strict rule dropped 2,504 drawn
-- works, 7 of 8 read right. Such a part keeps its end, the building word taken out with the rest
-- ("noapara": the title key runs "Noapara UP Complex" together, and the end must be inside it).
create or replace function etl.road_end_key(part text) returns text
language sql immutable parallel safe as $$
  select case
           when admin and not building then ''
           else regexp_replace(
                  regexp_replace(regexp_replace(regexp_replace(
                    case when admin then regexp_replace(n, '\m(complex|bhaban|bhabon|bhobon|p(a|o|ou|au)r(o|a)?s(a|o)ba|municipalit(i|y))\M', ' ', 'g') else n end,
                    '\m(g ?c ?c? ?r|zila|para|schul|ofice|moskue|primari|gobt|ujr|upajila|riber|utar|culbert|highwai)\M', ' ', 'g'), etl.road_generic_re(), ' ', 'g'),
                    '\m(\d+|[a-z])\M', ' ', 'g'),
                  '\s+', '', 'g')
         end
    from (select n,
                 n ~ '\m(u ?p|union|ward|p(a|o|ou|au)r(o|a)?s(a|o)ba|municipalit(i|y))\M'
                   or n ~ '(ইউপি|ইউ\.পি|ইউনিয়ন|ইউনিয়ন|ওয়ার্ড|ওয়ার্ড|পৌরসভা)' as admin,
                 n ~ '\m(ofice|parisad|parishad|complex|bhaban|bhabon|bhobon)\M'
                   or n ~ '(অফিস|পরিষদ|ভবন)' as building
            from (select coalesce(public.dm_norm(part), '') as n) x) y
$$;
create or replace function etl.road_ends(name text) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct k order by k), '{}')
    from (select etl.road_end_key(p) as k
            from unnest(regexp_split_to_array(regexp_replace(coalesce(name, ''), etl.road_end_sep_re(), '|', 'gi'), '\|')) p) e
   where length(k) >= 5
$$;

-- The ends a drawn road-name link shows (card K1, 23 Dec 2026; docs/LOCATE.md method 9): the parts of
-- the road's name as LGED writes them ("Dharla bridge", "Awliarhat G.C. Rd."), in the name's order,
-- whose end (etl.road_end_key) is one of `ends` (the rare ends the step kept) and is in the title key
-- `tx` (etl.road_title_key), an end inside another found end left out. The page says "the title
-- names Dharla bridge and Awliarhat G.C. Rd."; the keys ("dharla") are not words a reader knows. A
-- part found twice is listed once.
create or replace function etl.road_end_names(name text, tx text, ends text[]) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(p order by i), '{}')
    from (select distinct on (k) btrim(p) as p, i, k
            from (select p, i, etl.road_end_key(p) as k
                    from unnest(regexp_split_to_array(regexp_replace(coalesce(name, ''), etl.road_end_sep_re(), '|', 'gi'), '\|'))
                         with ordinality q(p, i)) a
           where length(k) >= 5 and k = any(ends) and strpos(coalesce(tx, ''), k) > 0
           order by k, i) f
   -- as etl.road_ends_in: "rampur" inside a found "rampurdanga" is the same word of the title
   where not exists (select 1 from unnest(ends) o
                      where o <> f.k and strpos(o, f.k) > 0 and strpos(coalesce(tx, ''), o) > 0)
$$;

-- An end is worth looking for only when few titles of the upazila hold it: at most 3% of all the
-- upazila's works (that drops the upazila's and the district's own names, and words every title
-- has), and in an upazila with fewer than 67 works (where 3% is under two) at most one.
create or replace function etl.road_end_rare(n_with integer, n_titles integer) returns bool
language sql immutable parallel safe as $$
  select n_with <= greatest(1, floor(0.03 * n_titles))
$$;

-- The text ends are looked for in: the title dm_norm'd with its spaces taken out.
create or replace function etl.road_title_key(t text) returns text
language sql immutable parallel safe as $$
  select replace(coalesce(public.dm_norm(t), ''), ' ', '')
$$;

-- How many of a road's (rare) ends a title key holds. An end inside another end that is also found
-- ("rampur" in "rampurdanga") is the same word of the title and is not counted again.
create or replace function etl.road_ends_in(tx text, ends text[]) returns integer
language sql immutable parallel safe as $$
  select count(*)::int
    from (select distinct e from unnest(ends) e where e <> '' and strpos(tx, e) > 0) f
   where not exists (select 1 from unnest(ends) o
                      where o <> f.e and strpos(o, f.e) > 0 and strpos(tx, o) > 0)
$$;

-- The same, for a title of several items ("(a) Improvement of X-Y road … (b) Improvement of Z-W
-- road …", the marks of etl.road_item_text): the ends must be in one item, or in the heading before
-- the first item, so the end of one item's road and the end of the next item's road do not make a
-- road that neither item names. The heading is read on its own, never with an item (unlike
-- etl.road_item_text, which keeps it with the items that cite a code): a heading is mostly the
-- union or the scheme ("Daulatpur Union : (1) … (3) … Doshpaika …"), and read with each item it
-- added 12 links of 36,746 candidates on 20 Dec 2026, all 12 wrong by hand. A title without two items
-- and a first one is read whole.
create or replace function etl.road_ends_one_item(t text, ends text[]) returns integer
language sql immutable parallel safe as $$
  with p as (
    select x, x ~ etl.title_item_mark_re() as item
      from regexp_split_to_table(coalesce(t, ''), etl.title_item_split_re()) x
  )
  select case
    when (select count(*) from p where item) < 2
         or not exists (select 1 from p where item and x ~* etl.title_item_first_re())
      then etl.road_ends_in(etl.road_title_key(t), ends)
    else (select max(etl.road_ends_in(etl.road_title_key(x), ends)) from p) end
$$;

-- A map road's name as its ends, in order, each end the words that say which place it is (method 1,
-- road_code_renumbered, card B5b). Read as etl.road_name_agrees reads them (split at "-", " to ",
-- " via ", brackets; generic words and numbers out; four letters or more), with the words
-- etl.road_end_key also takes out ("zila", "para", "office" and "vill." as dm_norm spells them, "GC R",
-- one-letter words …): "Zila Parishad(Baikhar)" has no "zila" end that a title's "Upazila" holds.
create or replace function etl.road_name_end_words(road_name text) returns table (i bigint, w text[])
language sql immutable parallel safe as $$
  select e.i, x.w
    from unnest(regexp_split_to_array(regexp_replace(coalesce(road_name, ''), etl.road_end_sep_re(), '|', 'gi'), '\|'))
         with ordinality e(p, i),
         lateral (select array_remove(regexp_split_to_array(btrim(
             regexp_replace(regexp_replace(regexp_replace(coalesce(public.dm_norm(e.p), ''),
               '\m(g ?c ?c? ?r|zila|jila|para|bil|schul|ofice|moskue|primari|gobt|ujr|upajila|riber|utar|culbert|highwai)\M', ' ', 'g'),
               etl.road_generic_re(), ' ', 'g'), '\m(\d+|[a-z])\M', ' ', 'g')), '\s+'), '') as w) x
   where cardinality(x.w) > 0 and length(array_to_string(x.w, '')) >= 4
$$;

-- The ends of a map road's name a text holds: {found, ends, termini} (etl.road_name_end_words; an
-- end is in the text run together, or word by word one letter off from five letters; an end the name
-- repeats - "Sankarpur-Sankarpur Vill." - is one end). termini is 1 when the road's first and last
-- ends are both found: the ends before any " via " and outside brackets ("Elasin UP Office-Fazilhati
-- UP Office via Maddayapara hat" runs from Elasin to Fazilhati; "(Kachua portion)" says which part).
-- A via or a bracket may be missing from a title, a terminus may not: "Tapamodupur GC-Annadanagar UP
-- Office via Jamtalihat" is not the title's "Tapamodhupur GC - Brammoni Kunda bazar via Jamtali hat",
-- and "Binodpur hat road-Magura-binod" is not "Magurabinod - Laluamajhira" (B5b hand read).
create or replace function etl.road_name_ends_found(road_name text, t text) returns int[]
language sql immutable parallel safe as $$
  with n as (
    select public.dm_norm(coalesce(t, '')) as tx
  ), keyed as (
    select array_to_string(w, '') as k, w from etl.road_name_end_words(road_name)
  ), main as (
    select i, array_to_string(w, '') as k
      from etl.road_name_end_words(regexp_replace(regexp_replace(coalesce(road_name, ''), '\([^)]*\)?', ' ', 'g'),
                                                  '\s+(via|bia)\s+.*$', '', 'i'))
  ), termini as (
    select k from main where i = (select min(i) from main) or i = (select max(i) from main)
  ), hit as (
    select k.k,
           position(k.k in replace(n.tx, ' ', '')) > 0
           or not exists (select 1 from unnest(k.w) x(word)
                           where not exists (select 1 from unnest(string_to_array(n.tx, ' ')) y(tw)
                                              where y.tw = x.word
                                                 or (length(x.word) >= 5 and abs(length(y.tw) - length(x.word)) <= 1
                                                     and public.levenshtein(y.tw, x.word) <= 1))) as found
      from keyed k, n
  )
  select array[(select count(distinct k) filter (where found) from hit)::int,
               (select count(distinct k) from keyed)::int,
               (not exists (select 1 from termini m where not exists (select 1 from hit h where h.k = m.k and h.found)))::int]
$$;

-- How many ends a map road's name has that say which road it is (etl.road_name_ends_found). 0 for
-- an unnamed road.
create or replace function etl.road_name_keyed_ends(road_name text) returns int
language sql immutable parallel safe as $$
  select (etl.road_name_ends_found(road_name, ''))[2]
$$;

-- The name check for a road found by a code other than the one the title cites (method 1,
-- road_code_renumbered, card B5b): etl.road_name_agrees, and of the name's ends
-- (etl.road_name_ends_found) at least two in the text, at most one missing, and never the road's
-- first or last end (only a via or a bracket may be missing). A one-end name
-- agrees on one word, and when the code is not the title's own that is too weak: of the one-end
-- names the B5b exploration read, "Kutakhali East Para Road", "Abdul Ali Road", "Upazila Road-V.T.I.",
-- "Malum Road" (the title's Malumbari), "Comkhali Village Road" and "B.D.R road (East <upazila>
-- road)" were another road of the same upazila. etl.road_name_agrees alone also lets a name of
-- many ends agree on two that a title may hold for another reason: "Zila Parishad(Baikhar)-Champata
-- road" agreed with "… via Champatala bazar Road … Sadar Upazila", "Shibchar H.Q. to Rajoir via
-- Utrail G.C., Sheruail U.P.Office, Baghmara Hat & Kabirajpur G.C." with a title of two other roads
-- (B5b small run). false for a one-end name; null as etl.road_name_agrees (no name, nothing to look
-- for). Tests: test_rules.sql.
create or replace function etl.road_name_agrees_firmly(road_name text, t text) returns bool
language sql immutable parallel safe as $$
  select case when a is not true then a else r[1] >= 2 and r[1] >= r[2] - 1 and r[3] = 1 end
    from (select etl.road_name_agrees(road_name, t) as a, etl.road_name_ends_found(road_name, t) as r) x
$$;

-- The roads of the 2014 file's uncoded units (card RD1, docs/LOCATE.md "Roads of the uncoded
-- upazilas"): may a unit's roads carry a derived code, and if not, why. Its prefix is the census one
-- (etl/places/build_road.sql: LGED's division digit + the P-code's district and upazila digits of
-- the upazila holding most of its segments); it is given only when
--   * that upazila holds 80% of the unit's segments or more (below, the unit is split between
--     upazilas, as Amtali with Taltali: which numbering its roads follow is not known);
--   * no road of the file itself carries the prefix (Lohajang's 35944 is the file's Srinagar: 100
--     of its 135 roads would take a file road's number), and no other uncoded unit derives it;
--   * the titles of works placed in that upazila cite it most, at least 20 times and in at least half
--     of their citations. That is the check the census digits need: LGED numbers some upazilas
--     itself (mostly newer ones: Kamalnagar's titles cite 45174, not the census 45133). On the 380
--     coded units (25 Dec 2026), the rule run as if they had no codes gives 345 a prefix, 336 of them
--     the file's own; the 9 others are units whose lines lie in an upazila whose titles cite the
--     census prefix, not the file's (Pabna's Ishwardi, Matlab Dakkhin, …). The 18 units LGED
--     numbers itself are all refused.
-- 'file' for a coded unit. Tests: test_rules.sql.
create or replace function etl.road_unit_status(coded boolean, share numeric, bbs_prefix text, prefix_in_file boolean,
                                                units_same_prefix int, cited_prefix text, cited_n int, cited_total int)
returns text language sql immutable parallel safe as $$
  select case when coded then 'file'
              when bbs_prefix is null or bbs_prefix !~ '^[1-6][0-9]{4}$' then 'no_census_prefix'
              when share is null or share < 0.8 then 'unit_split'
              when prefix_in_file is not false then 'prefix_in_file'
              when coalesce(units_same_prefix, 1) > 1 then 'prefix_shared'
              when coalesce(cited_n, 0) < 20 then 'titles_too_few'
              when cited_prefix is distinct from bbs_prefix then 'titles_cite_another_prefix'
              when cited_n < 0.5 * cited_total then 'titles_unclear'
              else 'derived' end
$$;

-- The derived code of an uncoded road: the unit's prefix and the four digits of its lgedcode, the
-- tail of its key ('lged2014:<unit>:<lgedcode>', etl/places/build_road.sql). DeshMap's reading of
-- the number, never an LGED ID: it only says where a cited code may be looked for, and the road's
-- name decides (36_locate.sql, road_code_derived). Null for a key or prefix of another shape.
create or replace function etl.road_code_derived(prefix text, road_key text) returns text
language sql immutable parallel safe as $$
  select case when prefix ~ '^[1-6][0-9]{4}$' and road_key ~ '^lged2014:[0-9a-f]{8}:[0-9]{4}$' then prefix || right(road_key, 4) end
$$;

-- Why an uncoded unit's road gets no derived code (card RD1; step 36), or null when it gets one:
-- the unit's own status when the unit is refused ('unit_split', 'titles_cite_another_prefix', …,
-- etl.road_unit_status); 'line_outside_unit_upazila' when under half the road's line lies in the
-- unit's upazila (unit_share, etl/places/build_road.sql: the unit passed, but this road lies mostly
-- in the next upazila, and the unit's numbering says nothing about where it is); 'no_code' when no
-- code can be formed (etl.road_code_derived null); 'code_of_a_file_road' when the derived code is a
-- file road's own (refused, never merged). Tests: test_rules.sql.
create or replace function etl.road_code_refused(unit_status text, unit_share numeric, derived_code text, collides boolean)
returns text language sql immutable parallel safe as $$
  select case when unit_status is distinct from 'derived' then coalesce(unit_status, 'unit_unknown')
              when unit_share is null or unit_share < 0.5 then 'line_outside_unit_upazila'
              when derived_code is null then 'no_code'
              when collides is not false then 'code_of_a_file_road'
              end
$$;

-- A title without the tags that say where the work is: e-GP's "[Jhenaidah-S]", "[Upazila-Sadar,
-- District-Kushtia]", "under Jhenaidah Sadar Upazila", "of Rajbari District", "District: Cumilla".
-- They hold the upazila's or the district's own name, which is also the end of many roads
-- ("Jhenidah (Hamdah) to Narikelbaria Gc"), so a road's end found only there is no sign the title
-- names that road (RD1 review: P-1931249, "Narikelbaria GC-Hatgopalpur GC [JHENAIDAH-S]", agreed
-- with that road on Jhenaidah and Narikelbaria). A word or two before "Upazila", "District", "Zila"
-- goes with it, so a road named after its upazila ("Kaliganj Upazila Road") loses that word too:
-- the reader below then only asks for more.
create or replace function etl.title_without_place_tag(t text) returns text
language sql immutable parallel safe as $$
  select regexp_replace(regexp_replace(regexp_replace(coalesce(t, ''),
           '\[[^\]]{0,80}\]', ' ', 'g'),
           '(?:\m(?:under|in|at|of)\s+)?(?:[A-Za-z.]+\s+){1,2}?(?:sadar\s+)?(?:upazila|upazilla|upozila|upojila|district|zila|zilla)\M\.?', ' ', 'gi'),
           '\m(?:upazila|upazilla|upozila|upojila|district|dist|zila|zilla)\s*[:-]\s*[A-Za-z.]+(?:\s+sadar)?', ' ', 'gi')
$$;

-- The name check of a derived code (method 1, road_code_derived, card RD1), on top of
-- etl.road_name_agrees_firmly: false when one of the road's first and last ends is found in the
-- text only inside its place tags (etl.road_name_ends_found on the text with and without them) and,
-- without the tags, fewer than two of the name's ends are found: nothing but the other terminus
-- says it is this road. A terminus the title also writes outside the tag counts as before
-- ("Jhenaidah-Narikelbaria road … [JHENAIDAH-S]"), and so does a road with two more ends found.
-- Only for derived codes: road_code_renumbered keeps the check it was measured with. null as
-- etl.road_name_agrees (no name). Tests: test_rules.sql.
create or replace function etl.road_name_beyond_tag(road_name text, t text) returns bool
language sql immutable parallel safe as $$
  select case when coalesce(btrim(road_name), '') = '' then null
              when f[3] = 1 and w[3] = 0 and w[1] < 2 then false
              else true end
    from (select etl.road_name_ends_found(road_name, t) as f,
                 etl.road_name_ends_found(road_name, etl.title_without_place_tag(t)) as w) x
$$;

-- Method 9 on the uncoded units' roads (gate road_named_uncoded, card RD1): a title that lists
-- several roads is no title of one road. One line cannot stand for a package (C-186464 lists 10
-- roads in 6 upazilas, and one of them was linked in Gouripur): two road codes or more (as method 1
-- reads them, etl.road_ids, or any nine-digit number starting 1-6), or two item marks or more (the
-- marks etl.road_item_text cuts at).
create or replace function etl.road_title_lists_roads(t text) returns bool
language sql immutable parallel safe as $$
  select (select count(distinct c) from (
            select r.road_code as c from etl.road_ids(t) r
            union all
            select m[1] from regexp_matches(translate(coalesce(t, ''), '০১২৩৪৫৬৭৮৯', '0123456789'), '(?<![0-9])([1-6][0-9]{8})(?![0-9])', 'g') m) x) >= 2
      or (select count(*) from regexp_split_to_table(coalesce(t, ''),
                                                     '(?:' || etl.title_item_split_re() || '|' || etl.title_item_bare_split_re() || ')', 'i') q(x)
           where x ~ etl.title_item_mark_re() or x ~* etl.title_item_bare_mark_re()) >= 2
$$;

-- Method 2. A purchase: goods or services bought for an office, with no building site of their own
-- (medicine, vehicles, computers and office supplies, food, consultancy, other goods and
-- services, electrical goods, the repair of vehicles, vessels and machines). About 44% of current
-- works. Not a purchase: goods built or installed into a named institution ("Supply, installation
-- … of passenger lift at Jashore Govt. Technical School"), materials bought for a road or an
-- embankment (they name the site they are for), and works of every site type. The work page then
-- says "This is a purchase; it has no building site. Bought by X, whose office is in Y."
create or replace function etl.installed_at_site(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(t, '') ~* '\m(install\w*|fitting|fixing|erection|erecting|commissioning)\M'
     and coalesce(t, '') ~* '\m(lifts?|elevators?|escalators?|solar|transformers?|sub-?stations?|generators?|pumps?|tube-?wells?|cctv|cc ?cameras?|close[d]? circuit|pv|fire (alarm|fighting|detection|hydrant)\w*|lightning|air[- ]?condition\w*|ac|a/c|chillers?|boilers?|incinerators?|water treatment|street ?lights?)\M'
     and coalesce(t, '') ~* '\m(school|college|madras+ah?|madrasha|hospital|health complex|clinic|mosque|masjid|bhaban|bhavan|building|university|institute|parishad|complex|market|bazar|offices?|campus|walkway|premises|compound)\M'
$$;
-- Words that say a title is building or repairing a place, not buying something (independent check
-- of L1, 10 Dec 2026): a misclassified work type must not turn "Construction of Boat Pass over …
-- Khal" (vehicles_equipment, for "boat"), "Construction of RCC Box Drain" or "Improvement of … Jame
-- Mosque" into "a purchase; it has no building site". Bangla: construction, repair, renovation,
-- food-for-work and work-for-money schemes (কাবিখা, কাবিটা), roads, earth filling, paving, tiles,
-- paint, installation, digging, drains, culverts, bridges, embankments; matched anywhere (Bangla
-- has no word boundary PostgreSQL's \m knows). English, for every nature: "construction of",
-- "constructing", "reconstruction". English, for nature works only (goods and services keep their
-- buildings: "Lift for Office Building" is bought), the civil-works words below.
create or replace function etl.site_work_words(nature text, title text) returns bool
language sql immutable parallel safe as $$
  -- the title without the project it is bought under or for ("Supply of bedding for the … Model
  -- Mosque under the project of "Construction of 560 Model Mosques"", "Purchase of Furniture Lot-1
  -- under Renovation … & Construction of Office Buildings … of BADC Project" are bought), and without the names of
  -- offices ("… Toyota pickup … of Road Sub-Division", "Ferry Construction Division")
  with h as (select regexp_replace(regexp_replace(coalesce(title, ''),
                      '\m(under|for)\s.{0,120}?\m(project|programme|program)\M.*$', '', 'i'),
                      '\m(roads?|highways?|construction|ferry|bridges?|buildings?|water supply|works?|e/?m|civil)\s+(sub-?)?(division|circle|zone|department|directorate|wing|cell)\M', ' ', 'gi') as t)
  select h.t ~ '(নির্মাণ|নির্মান|নিমার্ণ|সংস্কার|মেরামত|কাবিখা|কাবিটা|কাজের বিনিম(য়|য়)|রাস্তা|সড়ক|ভরাট|পাকাকরণ|পাকা করণ|মেঝ|টাইলস|রং করা|রঙ করা|রংকরণ|রঙের কাজ|স্থাপন|খনন|ড্রেন|কালভার্ট|ব্রীজ|ব্রিজ|সেতু|বাঁধ|প্যালাসাইটিং|প্যালা সাইটিং)'
      or h.t ~* '\m(construction\s+(of|works?)|constructing|re-?construction|construct\s+(of|an?|the))\M'
      -- works (not goods or services) that build, mend or wire a place; the name of an institution
      -- alone is not one ("Supply of educational materials … to … School" is bought)
      or (lower(coalesce(nature, '')) = 'works'
          -- vehicles, vessels, furniture, staff and hire keep their own rules
          and h.t !~* '\m(spare? ?parts?|vehicles?|trucks?|pick-?ups?|jeeps?|cars?|micro-?bus(es)?|bus|buses|ambulances?|engines?|ferr(y|ies)|vessels?|dredgers?|launch(es)?|boats?|furniture|computers?|man ?power|outsourc\w*|hiring|hire)\M'
          and h.t ~* '\m(construct\w*|improvement|renovat\w*|rehabilit\w*|re-?excavation|excavation|earth ?works?|landscap\w*|parking|shades?|sheds?|boundary|walls?|drains?|culverts?|bridges?|boat ?pass|boat landing|pillars?|street ?lights?|re-?wiring|wiring|roads?|embankments?|canals?|khal|ponds?|toilets?|latrines?|floors?|roofs?|tube-?wells?|water supply|pump house)\M')
  from h
$$;
create or replace function etl.is_purchase(nature text, work_type text, title text) returns bool
language sql immutable parallel safe as $$
  select case
    when work_type is null then false
    -- the title builds or repairs a place, whatever the work type says
    when etl.site_work_words(nature, title) then false
    -- no procurement nature (development projects, G-): a programme, bought only when its title
    -- says so ("যন্ত্রপাতি সংগ্রহ প্রকল্প", "Procurement of …"); otherwise not said to have no site
    when nature is null
         and coalesce(title, '') !~* '\m(procure\w*|supply|supplies|supplying|purchas\w*|hir(e|ing)|spare parts?|software)\M'
         and coalesce(title, '') !~ '(ক্রয়|ক্রয়|সরবরাহ|সংগ্রহ)' then false
    when work_type in ('vehicles_equipment', 'medical_supplies', 'it_office_supplies', 'food_relief', 'consultancy_services')
      or (work_type in ('other', 'electricity') and lower(coalesce(nature, '')) in ('goods', 'services'))
      -- a service with no site of its own whatever it is for (staff for a road project, guards,
      -- cleaners, hired cars), and goods that are consumables whatever building they are for
      or (lower(coalesce(nature, '')) = 'services'
          and coalesce(title, '') ~* '\m(out ?-?sourc\w*|recruit\w*|man ?power|staffs?|security (services?|guards?)|guards?|cleaning|cleaners?|janitor\w*|catering|hire|hiring|rental|insurance|audit\w*|training)\M')
      or (lower(coalesce(nature, '')) = 'goods'
          and coalesce(title, '') ~* '\m(cleaners?|fresheners?|tissues?|soaps?|detergents?|phenyl|bleach\w*|toiletr\w*|hand ?wash|sanitizers?)\M'
          and coalesce(title, '') !~* '\m(construct\w*|install\w*|repair\w*|renovat\w*)\M')
      -- the repair of vehicles, vessels and machines, not of a building or its fittings (a car
      -- park is a building: "Repair of multilevel digital car parking in Police Headquarter"). A
      -- jetty or ghat is the place repaired, unless the title numbers the vessel and the ghat is
      -- only where it lies ("… of ferry no UT-Type-1-055/2020 at Dowarabazar Ferry ghat"; second
      -- check of L1, C-2710813: 947 ferry repairs of RHD's ferry divisions, 20 of 20 read were a
      -- ferry's engine, deck or hull). A pontoon at a ghat is the ghat's landing stage: a site.
      or (work_type = 'repair_maintenance'
          and coalesce(title, '') ~* '\m(vehicles?|jeeps?|cars?|pick-?ups?|micro-?bus(es)?|ambulances?|trucks?|lorr(y|ies)|motor ?cycles?|buses|engines?|machines?|machinery|equipments?|computers?|printers?|photocopiers?|vessels?|boats?|dredgers?|launch(es)?|ships?|pontoons?|tyres?|tires?|batter(y|ies)|spare ?parts?|tractors?|excavators?|rollers?|bulldozers?|ferr(y|ies)|tug|barges?)\M'
          and coalesce(title, '') !~* '\m(building|bhaban|bhavan|room|roof|toilet|floor|walls?|quarters?|residence|school|college|hospital|mosque|office (building|premises)|garage|shed|road|parking|car ?park)\M'
          and (coalesce(title, '') !~* '\m(jetty|ghat)\M'
               or coalesce(title, '') ~* '\m(ferr(y|ies)|vessels?|launch(es)?|boats?|dredgers?|tug|barges?|ships?)\s*(no\M|number\M|#)'))
    then not etl.installed_at_site(title)
    else false end
$$;

-- ------------------------------------------------------------------------------------------
-- Round 2, R1: records from other warehouse sources (docs/DATA.md "Other sources (round 2, R1)").
-- Pure rules; the build is 12_sources.sql.

-- The kinds of record and what they are for the work they belong to:
--   egp       plan, tender, contract (e-GP)
--   council   local_work (union and upazila portals)
--   project   project (gov_projects), adp_project (ADP books), aid_project (ERD AIMS),
--             agency_project (agency project lists): a programme or scheme under way by its listing
--   award     wb_award, wb_contract, aiib_contract, mdb_award, bppa_award, bppa_noa: a contract
--             awarded or signed, published outside e-GP (or beside it)
--   order     ecnec_approval, relief_order, relief_local: an approval or an allocation order,
--             nothing yet about the work being done
create or replace function etl.kind_family(kind text) returns text
language sql immutable parallel safe as $$
  select case
    when kind in ('plan', 'tender', 'contract') then 'egp'
    when kind = 'local_work' then 'council'
    when kind in ('project', 'adp_project', 'aid_project', 'agency_project') then 'project'
    when kind in ('wb_award', 'wb_contract', 'aiib_contract', 'mdb_award', 'bppa_award', 'bppa_noa') then 'award'
    when kind in ('ecnec_approval', 'relief_order', 'relief_local') then 'order'
  end
$$;

-- A work "under way" whose record gives no completion date at all is "completion not published"
-- (etl.feed_stage's last argument) when nothing would ever say otherwise: a council's portal line
-- (review round 3), and since R1 a contract published outside e-GP (World Bank, AIIB, IsDB, BPPA:
-- 4,085 World Bank notices of 2005-2026 read as live "under way"). By the work's address (anchor).
create or replace function etl.undated_unpublished(anchor_record_id text) returns bool
language sql immutable parallel safe as $$
  select coalesce(anchor_record_id ~ '^(L|WN|WC|B|BN|MC|MN)-', false)
$$;

-- Which record a work is shown by when it has no e-GP record (lower first): its address
-- (/w/<anchor>) stays the one it had before R1 when an older kind is among its members.
create or replace function etl.kind_rank(kind text) returns int
language sql immutable parallel safe as $$
  select case kind
    when 'contract' then 1 when 'tender' then 2 when 'plan' then 3 when 'local_work' then 4
    when 'project' then 5 when 'adp_project' then 6 when 'wb_award' then 7 when 'wb_contract' then 8
    when 'bppa_award' then 9 when 'bppa_noa' then 10 when 'aiib_contract' then 11 when 'mdb_award' then 12
    when 'aid_project' then 13 when 'agency_project' then 14 when 'ecnec_approval' then 15
    when 'relief_order' then 16 when 'relief_local' then 17 else 20 end
$$;

-- ------------------------------------------------------------------------------------------
-- Stage 1 fixes (11 Dec 2026): one work, never two between the round-2 sources; persons'
-- names; placeholders.

-- A package number as a key: lower case, letters and digits, with a fiscal year written one way
-- ("2017-18", "2017-2018" and "17-18" are all "1718") and a leading "Package No." taken off; the
-- placeholders "Not applicable", "N/A", "none" are no key (NULL). Third independent check of R1:
-- "MGSP/SHA/2017-18/W-05" and "MGSP/SHA/2017-2018/W-05" are one package.
-- A date the source printed with a misread year is no date (second independent check of the
-- stage-1 fixes, 12 Dec 2026: ten BPPA reports signed "0024-03-05" - a two-digit year read as the
-- year 24 - were shown as "Signed 5 March 24" and as under way since then). Before 1971 nothing in
-- these sources was signed; such a date is unknown (NULL).
create or replace function etl.plausible_date(d date) returns date
language sql immutable parallel safe as $$
  select case when d >= date '1971-01-01' then d end
$$;

-- A notice that cancels an award or its notification ("Cancellation of Notification of Award",
-- "Cancellation of NOA", "NOA … is hereby cancelled") is not a work.
create or replace function etl.cancels_award(t text) returns bool
language sql immutable parallel safe as $$
  -- (at the start of any part: "Notification of Award . Cancellation of Notification of Award (NOA)
  -- issued against …", title and reference description joined)
  select coalesce(t ~* '(^|\.\s)\W*(notice\s+(of|for)\s+)?cancell?ation\s+of\s+(the\s+)?(notification\s+of\s+award|noa|award|letter\s+of\s+acceptance|loa|contract)\M'
               or t ~* '\m(noa|notification\s+of\s+award|award)\M[^.]{0,80}\m(is|has\s+been|was)\s+(hereby\s+)?cancell?ed\M', false)
$$;

-- A BPPA invitation reference as a key: letters and digits, lower case, without its date ("Date :
-- 24/01/2018", ", dt. 20.08.2017", "Issue date: …", "Dated 08 January 2023"), a leading "No." /
-- "Contract No.", and leading zeros of a number ("E-06" is "E-6"). Lots of one tender carry refs of
-- their own ("…2022-39", "…2022-40"); copies of one report carry one ref, written either way.
-- NULL when fewer than 6 letters and digits are left.
create or replace function etl.ref_key(t text) returns text
language sql immutable parallel safe as $$
  select case when length(k) >= 6 then k end
    from (select lower(regexp_replace(regexp_replace(
                 regexp_replace(regexp_replace(coalesce(t, ''),
                   '\s*[,&;]?\s*\(?\s*(issue\s+)?(date|dated|dt)\M.*$', '', 'i'),
                   '^\s*((contract|memo|ref(erence)?)\s*)?(no|nong)\M\.?\s*[:.]?\s*', '', 'i'),
                 '(^|[^0-9])0+([0-9])', '\1\2', 'g'),
                 '[^A-Za-z0-9]+', '', 'g')) as k) x
$$;

create or replace function etl.pkg_key(t text) returns text
language sql immutable parallel safe as $$
  select case when k is null or k in ('notapplicable', 'na', 'none', 'nil', 'nill', 'null', 'tbd', 'noa') or length(k) < 3 then null else k end
    from (select lower(regexp_replace(
                 regexp_replace(
                 regexp_replace(coalesce(t, ''),
                   '^\s*(package|pkg|pakage|packet)\s*(no|number|#)?\s*[.:#\-]*\s*', '', 'i'),
                   '(?<![0-9])(?:19|20)?([0-9]{2})\s*[-/–\s]\s*(?:19|20)?([0-9]{2})(?![0-9])', '\1\2', 'g'),
                 '[^A-Za-z0-9]+', '', 'g')) as k) x
$$;

-- Two package keys name one package: equal, or one ends the other ("PIU/GAF-9" and
-- "e-TENDERPIU/GAF-9"), or one starts the other and goes on with a letter or a mark, not a digit
-- ("BWDB/G-25" and "BWDB/G-25/2021-22", "…/W-05" and "…/W-05/Lot-3"; never "G-1" and "G-105").
-- Either key NULL: no answer (NULL).
create or replace function etl.pkg_match(a text, b text) returns bool
language sql immutable parallel safe as $$
  select case when a is null or b is null then null
              else a = b or a like '%' || b or b like '%' || a
                   or (least(length(a), length(b)) >= 5
                       and ((b like a || '%' and not (a ~ '[0-9]$' and substr(b, length(a) + 1, 1) ~ '[0-9]'))
                            or (a like b || '%' and not (b ~ '[0-9]$' and substr(a, length(b) + 1, 1) ~ '[0-9]')))) end
$$;

-- A winner's name as a key: lower-case letters and digits, without "M/S" or "Messrs" and without
-- what a bracket adds ("… (JV) (JVCA - VIEW DETAILS)", "… ( JVCA Partners [Business Share]: …)").
-- (Not etl.firm_key: step 60 defines that one, with spaces, for the debarment lists.)
create or replace function etl.award_firm_key(t text) returns text
language sql immutable parallel safe as $$
  -- (a short name keeps its bracket: "SA-RB (JV)" is not "sarb")
  select case when length(k) >= 5 then k when length(k0) >= 5 then k0 end
    from (select lower(regexp_replace(regexp_replace(n, '\s*[(\[].*$', ''), '[^A-Za-z0-9]+', '', 'g')) as k,
                 lower(regexp_replace(n, '[^A-Za-z0-9]+', '', 'g')) as k0
            -- ("Limited" and "Ltd" are one word: "<firm> Ltd" and "<firm> Limited" printed twice;
            -- check of the stage-1 fixes)
            from (select regexp_replace(regexp_replace(coalesce(t, ''), '^\s*(m\s*/\s*s|messrs|mess?ers)\.?', '', 'i'),
                                        '\mlimited\M', 'ltd', 'gi') as n) y) x
$$;
-- One winner: two keys equal, one the start of the other (a name printed with its address), or
-- alike (trigram similarity 0.8: "Technicologis" / "Technologists"). Either NULL: no answer.
create or replace function etl.firm_match(a text, b text) returns bool
language sql immutable parallel safe as $$
  select case when a is null or b is null then null
              else a = b or a like b || '%' or b like a || '%' or public.similarity(a, b) >= 0.8 end
$$;

-- Whether a text repeats a person's name the source prints elsewhere on the same record (an
-- individual consultant's contract reference "S-11.2: <NAME> (PROC. CONS)" beside the supplier
-- "MD. <NAME>"): two or more words of three letters or more of the name, not honorifics or common
-- first words, are words of the text.
create or replace function etl.repeats_name(t text, name text) returns bool
language sql immutable parallel safe as $$
  -- (and the supplier reads as a person, or the text gives the name in closing brackets or after
  -- "INT'L:" / "NAT'L:": a firm whose name does not read as one - "GLOBAL EXPO" - is no person)
  select (etl.person_name_shaped(regexp_replace(coalesce(name, ''), '^\s*(md|mr|mrs|ms|dr|engr)\.?\s+', '', 'i'))
          or etl.names_person(name)
          or coalesce(t, '') ~ '\(\s*[A-Za-z][A-Za-z. ]+\)\s*$' or coalesce(t, '') ~* '^\s*(int|nat)''?l\s*:')
     and coalesce((select count(distinct w) from regexp_split_to_table(lower(coalesce(name, '')), '[^a-z]+') w
                    where length(w) >= 3 and w not in ('mohammad', 'mohammed', 'muhammad', 'mohd', 'abdul', 'abdur', 'syed', 'sheikh',
                                                       'the', 'and', 'individual', 'consultant', 'consultants', 'ltd', 'limited')
                      and (lower(coalesce(t, '')) ~ ('\m' || w || '\M')
                           -- (a word spelled a letter apart: "EXAMPL" for "EXAMPLE"; second check of
                           -- the stage-1 fixes)
                           or (length(w) >= 5 and exists (select 1 from regexp_split_to_table(lower(coalesce(t, '')), '[^a-z]+') tw
                                                          where length(tw) >= 4 and abs(length(tw) - length(w)) <= 1
                                                            and public.levenshtein(tw, w) <= 1)))) >= 2, false)
$$;

-- Taka to the US dollar in a year, the lowest and highest the rate could be for a contract signed
-- that year: Bangladesh Bank's year range (the lower bound of the year before too, for a price
-- fixed at the bid), with 5% either side. Third independent check of R1: BPPA's report and the
-- World Bank's contract of one contract print Tk and US$ amounts whose ratio follows the year's
-- rate (median 84.7 in 2018, 106.4 in 2023, 122.7 in 2026). NULLs before 2006.
create or replace function etl.usd_taka_band(y int, out lo numeric, out hi numeric)
language sql immutable parallel safe as $$
  with r(yr, lo, hi) as (values
    (2006, 65, 72), (2007, 68, 70), (2008, 68, 69.5), (2009, 68.5, 69.5), (2010, 69, 71), (2011, 70, 82),
    (2012, 77, 84), (2013, 77, 82), (2014, 77, 78), (2015, 77, 79), (2016, 78, 80), (2017, 79, 83),
    (2018, 83, 84.5), (2019, 84, 85), (2020, 84, 85), (2021, 84, 86), (2022, 86, 107), (2023, 104, 111),
    (2024, 109, 120), (2025, 119, 123), (2026, 120, 123))
  select round(0.95 * least(c.lo, coalesce(p.lo, c.lo)), 2), round(1.05 * c.hi, 2)
    from r c left join r p on p.yr = c.yr - 1
   where c.yr = least(y, 2026)
$$;

-- A run of words that reads as a person's name (third independent check of R1: World Bank
-- contracts of individual consultants titled "PMU-S-286: <FULL NAME>", "S-268: <FULL NAME>",
-- "Sr. <name>"; BPPA's procuring entity printed as an official's name with no honorific): two to
-- six words of letters (initials with or without a full stop, "A. K. M.", "AZM"), none a word of
-- a post, an office, a place or a thing, and at least one a common part of a Bangladeshi name, or
-- two initials before it. "<Name> Bridge", "<Name> College", "Procurement Specialist" are not names.
create or replace function etl.person_name_shaped(t text) returns bool
language sql immutable parallel safe as $$
  with w as (
    select array_remove(regexp_split_to_array(btrim(regexp_replace(lower(coalesce(t, '')), '[.]', ' ', 'g')), '\s+'), '') as w
  )
  select coalesce(
       cardinality(w.w) between 2 and 6
   and btrim(t) ~ '^[A-Za-z][A-Za-z. ]*[A-Za-z.]$'
   and not exists (select 1 from unnest(w.w) x(x) where x ~ ('^(senior|junior|chief|deputy|assistant|asst|associate|additional|addl|principal|lead|team|'
         || 'consultants?|consultancy|specialists?|experts?|advis[eo]rs?|officers?|engineers?|managers?|directors?|coordinators?|accountants?|auditors?|'
         || 'architects?|planners?|economists?|analysts?|programmers?|operators?|secretary|staff|translators?|trainers?|facilitators?|estimators?|surveyors?|'
         || 'executive|superintending|divisional|project|programme|program|procurement|financial|finance|management|monitoring|evaluation|technical|'
         || 'social|environmental|gender|legal|communications?|national|international|individual|firm|services?|support|study|survey|design|'
         || 'supervision|implementation|training|research|development|unit|office|division|department|directorate|ministry|board|authority|'
         || 'corporation|company|ltd|limited|bank|university|college|school|madrasa|hospital|institute|academy|centre|center|council|commission|'
         || 'road|bridge|market|bazar|building|bhaban|complex|union|upazila|district|zila|city|pourashava|sadar|power|plant|station|port|'
         || 'water|supply|goods|works|equipment|vehicles?|system|software|hardware|data|network|internet|activities|personnel|body|'
         || 'bangladesh|dhaka|national|aviation|aerospace|railway|wasa|section|cell|wing|circle|zone|region|north|south|east|west|forest|'
         || 'memorial|foundation|trust|society|mission|smriti|setu|chattar|chottor|stadium|park|hall|museum|mosque|masjid|mazar|'
         || 'and|of|for|the|in|on|to|at|with|by|from|under|phase|lot|package|contract|agreement|selection|hiring|ngo|brac|care|vision|'
         -- (a firm's words: "S H Enterprise is recommended …" is a firm; check of the stage-1 fixes)
         || 'enterprises?|enterprize|traders?|trading|builders?|associates?|brothers|sons|construction|engineering)$'))
   and (exists (select 1 from unnest(w.w) x(x) where x = any (array[
         'md', 'mohammad', 'mohammed', 'muhammad', 'mohd', 'abdul', 'abdur', 'abu', 'syed', 'sayed', 'sheikh', 'shaikh', 'islam', 'rahman',
         'rahim', 'hossain', 'hussain', 'hosain', 'hussein', 'hasan', 'hassan', 'haque', 'huq', 'hoque', 'chowdhury', 'choudhury',
         'chowdhuri', 'khan', 'ahmed', 'ahmad', 'uddin', 'alam', 'karim', 'ali', 'akter', 'akhter', 'akhtar', 'begum', 'khatun',
         'sarker', 'sarkar', 'saha', 'kumar', 'chakraborty', 'chakrabarty', 'das', 'roy', 'miah', 'mia', 'mahmud', 'mahmood',
         'rashid', 'kabir', 'aziz', 'sultana', 'bhuiyan', 'bhuiya', 'talukder', 'mollah', 'molla', 'mondal', 'mandal', 'biswas',
         'ghosh', 'sen', 'dey', 'paul', 'huda', 'zaman', 'uzzaman', 'siddique', 'siddiqui', 'howlader', 'sikder', 'bin', 'nahar',
         'parvin', 'parveen', 'ferdous', 'majumder', 'mazumder', 'barua', 'chandra', 'nath', 'bhattacharya', 'banerjee',
         'mukherjee', 'sharif', 'kamal', 'jahan', 'matin', 'mannan', 'hamid', 'jalil', 'latif', 'malik', 'mallik', 'razzak',
         'razzaque', 'razzaq', 'salam', 'sattar', 'faruk', 'faruque', 'farooq', 'akbar', 'anwar', 'nurul', 'aminul', 'ashraful',
         'saiful', 'shafiqul', 'rafiqul', 'mizanur', 'mostafa', 'mustafa', 'habib', 'iqbal', 'hafiz', 'kader', 'quader', 'shahid',
         'shahidul', 'zahid', 'jahid', 'hassain', 'akand', 'pramanik', 'sarder', 'sardar', 'shikder', 'munshi', 'patwary', 'bepari',
         'khondaker', 'khandaker', 'khondoker', 'khandakar', 'fatema', 'fatima', 'nasrin',
         -- (initials written together: "AKM <name>", "MA <name>")
         'akm', 'asm', 'abm', 'azm', 'atm', 'afm', 'ahm', 'anm', 'sk', 'ma']))
        -- (initials lead a name: "A. K. M. <name>", "G M <name>"; not a firm's "S. A.")
        or btrim(t) ~* '^([a-z](\.\s*|\s+)){2,}[a-z]{2,}'),
   false)
    from w
$$;

-- A run of two to four capitalised words that reads as a name whatever its origin ("John Example",
-- "Jane Example Smith": independent check of the stage-1 fixes, 11 Dec 2026) - no word of a post,
-- an office, a place or a thing (the words etl.person_name_shaped refuses). Used only where the
-- text says the part is a person (an individual's contract after its post, "<Name> is
-- recommended", a winner followed by his post), never on its own: "Global Expo" has this shape.
create or replace function etl.western_name_shaped(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(btrim(t) ~ '^[A-Z][A-Za-z''.-]*(\s+[A-Z][A-Za-z''.-]*){1,3}$'
     and btrim(t) ~ '[a-z]|^[A-Z.'' -]+$'
     and not exists (select 1 from regexp_split_to_table(lower(btrim(t)), '[\s.]+') x
                      where x <> '' and (x ~ ('^(senior|junior|chief|deputy|assistant|asst|associate|additional|addl|principal|lead|team|'
         || 'consultants?|consultancy|specialists?|experts?|advis[eo]rs?|officers?|engineers?|managers?|directors?|coordinators?|accountants?|auditors?|'
         || 'architects?|planners?|economists?|analysts?|programmers?|operators?|secretary|staff|translators?|trainers?|facilitators?|estimators?|surveyors?|'
         || 'executive|superintending|divisional|project|programme|program|procurement|financial|finance|management|monitoring|evaluation|technical|'
         || 'social|environmental|gender|legal|communications?|national|international|individual|firm|services?|support|study|survey|design|'
         || 'supervision|implementation|training|research|development|unit|office|division|department|directorate|ministry|board|authority|'
         || 'corporation|company|ltd|limited|bank|university|college|school|madrasa|hospital|institute|academy|centre|center|council|commission|'
         || 'road|bridge|market|bazar|building|bhaban|complex|union|upazila|district|zila|city|pourashava|sadar|power|plant|station|port|'
         || 'water|supply|goods|works|equipment|vehicles?|system|software|hardware|data|network|internet|activities|personnel|body|'
         || 'bangladesh|dhaka|aviation|aerospace|railway|wasa|section|cell|wing|circle|zone|region|north|south|east|west|forest|'
         || 'memorial|foundation|trust|society|mission|smriti|setu|stadium|park|hall|museum|mosque|masjid|mazar|'
         || 'and|of|for|the|in|on|to|at|with|by|from|under|phase|lot|package|contract|agreement|selection|hiring|ngo|brac|care|vision|'
         || 'inc|llc|plc|gmbh|corp|co|group|global|expo|trade|traders?|enterprises?|construction|associates?|solutions?|systems?|tech|'
         || 'technologies|technology|international|consulting|limited|pvt|jv|new|contract|signed|awarded|recommended)$')
                                         or x ~ '[0-9]')), false)
$$;

-- A title that is not a title (third independent check of R1): "Contract signed", "He has been
-- selected as first rank", "Singed Contract is attached", "Not Applicable", "N/A", "NOA", or only
-- the kind of procurement ("Goods", "Works").
create or replace function etl.placeholder_title(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(
       btrim(t) ~* '^\W*(n\s*/?\s*a|not\s+applicable|none|nil|noa|tbd|goods|works?|services?|consultancy|contract)\W*$'
    or btrim(t) ~* '^\W*(the\s+)?(contract|agreement)\s+(is\s+|has\s+been\s+|was\s+)?(sign(ed)?|singed)(\s+(and\s+)?(completed|done))?\W*$'
    or btrim(t) ~* '^\W*(singed|signed)\s+(contract|agreement)\s+(is\s+)?attached\W*$'
    or btrim(t) ~* '^\W*(evaluation|contract signing|signing)\s+(is\s+)?(completed|done)\W*$'
    or btrim(t) ~* '^\W*(he|she|they|the (firm|consultant|bidder))\s+(has|have)\s+been\s+(selected|awarded)'
    -- (independent check of the stage-1 fixes: "Contract signed on 01/08/2022", "<firm> is
    -- recommended for contract sign", "Invitation for Contract Signing", "Letter of Contract
    -- Signing of Proposal ID: 1232259")
    or btrim(t) ~* '^\W*(the\s+)?(contract|agreement)\s+(is\s+|has\s+been\s+|was\s+)?(sign(ed)?|singed)\s+on\s+[0-9a-z ,./-]{6,20}\W*$'
    or btrim(t) ~* '^.{2,80}\s(is|has\s+been|was)\s+recommended\s+for\s+(the\s+)?(contract|award|signing)(\s+sign(ing)?)?\W*$'
    or btrim(t) ~* '^\W*(invitation|notification|notice|letter)\s+(for|of)\s+(the\s+)?contract\s+sign(ing)?(\s+of\s+(proposal|tender|bid)\s+(id|no)\.?\s*[:#]?\s*[0-9]+)?\W*$',
    false)
$$;

-- A supplier or winner as published, but only when the name reads as a firm. The development
-- banks and BPPA print individual consultants by their own names (a person hired as
-- Procurement Specialist), and DeshMap shows no private person's name (round 2 brief); the
-- World Bank's placeholder "INDIVIDUAL CONSULTANT" is not a name either. NULL otherwise; the
-- record's page still links the source.
-- An official's post is not a firm (second independent check of R1: BPPA notice BN-2064's
-- "winner" was the signing Superintending Engineer, by name; BN-4264's "Executive Engineer, RHD"):
-- a government post with no firm word beside it, and a person's name with an honorific and a post
-- ("Mr. … Director, Strategic Sales …"), are not shown.
create or replace function etl.firm_name_shown1(name text, method text default null) returns text
language sql immutable parallel safe as $$
  select case
    when etl.blank(name) is null then null
    when coalesce(method, '') ~* 'individual' then null
    when btrim(name) ~* '^(individual( consultants?)?|consultants?|n/?a|none|-+)\.?$' then null
    when name ~* ('\m((superintending|executive|assistant|sub[- ]?assistant|chief|additional chief|deputy|sub[- ]?divisional|upazila|district)\s+engineer'
                  || '|project director|director general|deputy director|assistant director|secretary|registrar|commissioner|procuring entity)\M')
         and name !~* '\m(ltd|limited|pvt|plc|inc|llc|gmbh|corp\w*|compan(y|ies)|enterprises?|constructions?|traders?|jv|joint venture|consortium)\M'
         and name !~* '^\s*m\s*/\s*s\M' and name !~ '(মেসার্স|লিমিটেড|লি\.)' then null
    when name ~* '^\s*(mr|mrs|ms|miss|dr|engr|prof)\.?\s+[a-z]' and name ~* '\m(director|chairman|managing|proprietor|ceo|manager|representative)\M' then null
    when name ~* ('\m(ltd|limited|pvt|plc|inc|llc|llp|gmbh|corp|corporation|co|company|companies|enterprises?|'
                  || 'constructions?|construction|builders?|developers?|traders?|trading|engineers?|engineering|'
                  || 'consult\w*|associates?|bureau|international|industr(y|ies)|group|firm|agency|foundation|'
                  || 'institute|university|consortium|jv|joint venture|services?|solutions?|technolog(y|ies)|tech|'
                  || 'systems?|society|trust|bank|stores?|house|printers?|press|suppl(y|ies|iers?)|electric\w*|'
                  || 'works|workshop|motors?|pharma\w*|lab|labs|laborator(y|ies)|networks?|communications?|'
                  || 'telecom|power|energy|centre|center|sons|brothers|partners|holdings?|'
                  || 'ngo|council|authority|department|directorate|ministry|organi[sz]ation|programme|program|'
                  || 'hospital|clinic|studio|media|multimedia|design|architects?|surveys?|research|academy|college|school|'
                  || 'trade|plaza|mart|shop|hardware|auto|graphics|agro|chemicals?|steel|cement|paper|garments?|textiles?|'
                  || 'computers?|electronics|machinery|equipments?|solar|mills?|bricks?|transport|logistics|shipping|'
                  || 'travels?|tours?|hotel|caterers?|decorators?|security)\M')
         or name ~* '^\s*m\s*/\s*s\M'
         or name ~ '(লিমিটেড|লি\.|এন্টারপ্রাইজ|এন্টাঃ|কনস্ট্রাকশন|ট্রেডার্স|মেসার্স|জেভি|কর্পোরেশন|এসোসিয়েটস|ইঞ্জিনিয়ার্স|বিল্ডার্স|সাপ্লায়ার্স|প্রাইভেট)'
      then btrim(name)
  end
$$;


-- Titles that are about elections, Members of Parliament or constituencies are not shown (CLAUDE.md:
-- nothing election-related, no union_reps / mps): an ERD project "Strengthening Election
-- Management", a relief order "in favour of the women MPs", a blanket allocation by constituency
-- ("(জয়পুরহাট-২)"), a KABIKHA "নির্বাচনি বরাদ্দ" (constituency allocation). Bangla নির্বাচন also means
-- selection ("প্রকল্প নির্বাচন"); such titles are left out too (when unsure, leave it out).
create or replace function etl.about_election(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(t ~* '\m(elections?|electoral|voters?|parliament\w*|constituenc(y|ies)|MPs?)\M'
                  or etl.bn_fold(t) ~ etl.bn_fold('(নির্বাচন|ভোটার|এমপি|এম\.পি|সংসদ|আসন(?!্))')
                  or t ~ '\(\s*[ঀ-৿]+\s*-\s*[০-৯0-9]{1,2}\s*\)', false)
$$;

-- The narrow election rule, for projects and contract awards (independent check of R1): the wide
-- rule above would drop Dhaka MRT "(লাইন-৬)" (a constituency-like bracket) and "এইচপিএমপি" (an "MP"
-- inside an acronym). A project or award is left out when it is about elections, voting or
-- constituencies (the Election Commission's out-of-country voting system, ICT "in the electoral
-- process") or names Members of Parliament ("সংসদ সদস্য ভবন ও এমপি হোস্টেল", "Honourable Member of
-- Parlament"). The Parliament Secretariat's own purchases (CCTV, an ECG machine) are not about
-- elections and stay. Second independent check of R1: the rule read the buyer's name - "… for
-- Bangladesh Election Commission" left two of the Commission's purchases out while its other
-- purchases (BPPA, e-GP) stayed, and "stakeholder constituencies" left a BWDB communication
-- officer out. The Election Commission's name is now not read as being about elections (its
-- identity-card and IT purchases stay, as in e-GP); what it buys for elections, voting, voters
-- (the voter roll), ballots or voting machines is left out. Whether all of the Commission's
-- procurement should go is the owner's ruling (docs/DATA.md §2).
create or replace function etl.election_work(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(x ~* '\m(elections?|electoral|voters?|voting|ballots?|EVMs?|electronic voting|members? of parl[i]?ament|(parliamentary|electoral) constituenc(y|ies))\M'
                  or etl.bn_fold(x) ~ etl.bn_fold('(নির্বাচন|ভোট|ব্যালট|ইভিএম|সংসদ সদস্য|সংসদীয় আসন)'), false)
    from (select regexp_replace(regexp_replace(coalesce(t, ''), '\m(the\s+)?(bangladesh\s+)?election\s+commission(\s+secretariat)?\M', ' ', 'gi'),
                                '(বাংলাদেশ\s+)?নির্বাচন\s+কমিশন(\s+সচিবালয়)?', ' ', 'g') as x) y
$$;

-- A title that names a private person (independent check of R1): an individual consultant's
-- contract printed with the person's name ("Mr. Abc Example", "S-248: MD. ABC EXAMPLE (UPM
-- SPECIALIST)", "A contract has been signed with Md. … as Program Specialist"). DeshMap names no
-- private person; such a title is not shown (the record and its source link stay). True when
--   the title starts with an honorific (it is a person's name),
--   it says a contract was signed with / awarded to someone with an honorific, or
--   the method is an individual's (individual consultant, single source, direct) and an honorific
--   is followed by a name. A road "to Mr. Babul Saheb bari" or "Dr. M. A. Wazed Miah Textile
--   Engineering College" in a works contract is a place, not a hired person.
-- Abbreviations that are not honorifics ("MS Office", "MS plate", "DR site", "MR kits") are not
-- followed by a full stop or a capitalised name.
create or replace function etl.names_person(t text, method text default null) returns bool
language sql immutable parallel safe as $$
  select coalesce(
       t ~ '^\s*(Mr|Mrs|Ms|Miss|Dr|Md|Engr|Prof)\.?\s+[A-Z]'
    or t ~* '^\s*(mr|mrs|ms|miss|dr|md|engr|prof)\.\s*[a-z]'
    or t ~ '^\s*(জনাব|বেগম|ডঃ|ড\.|মোঃ|মো:|মোছাঃ)'
    or (t ~* '\m(with|to)\s+(mr|mrs|ms|miss|dr|md|engr|prof)\.?\s+[a-z]'
        and t ~* '\m(contracts?|agreements?|award\w*|signed|appointed|engaged|hired|recommended|selected)\M')
    or (coalesce(method, '') ~* '(individual|\mics?\M|\mindv\M|single source|direct|consultant)'
        and (t ~* '\m(mr|mrs|ms|miss|dr|md|engr|prof)\.\s*[a-z]' or t ~ '\m(Mr|Mrs|Ms|Miss|Dr|Md|Engr|Prof)\s+[A-Z][a-z]'))
    -- (second independent check of R1: names with no honorific) a contract "between" a body and
    -- someone who is not a body ("between SDF and Aziz …", "between PD, HEQEP & Mohammad …"), and
    -- a hired post followed by a name in brackets ("CONSULTANT, RHD(MOHAMMAD …)") or by
    -- Mohammad / Muhammad / Mohammed as a first name
    -- (one "and" after "between", and no "of", "for", "on" … in the last part: a name has none;
    -- "MoU between MOHFW and UNICEF for execution of …" is two bodies)
    or (t ~* '\mbetween\M((?!\s(and|&)\s).)*\s(and|&)\s+([a-z.]+\s+){1,4}[a-z.]+\s*$'
        and t !~* '\mbetween\M.*\s(and|&)\s.*\s(and|&)\s'
        and substring(t from '(?i).*\s(?:and|&)\s+(.*)$') !~* '\m(of|for|on|in|to|the|at|by|with)\M'
        and (t ~* '\m(contracts?|agreements?)\M' or coalesce(method, '') ~* '(individual|\mics?\M|single source|direct|consultant)')
        and t !~* '\m(roads?|bridges?|construction|culverts?|embankments?|canals?|khal|drains?|repair\w*|rehabilitation|supply|works)\M'
        and substring(t from '(?i).*\s(?:and|&)\s+(.*)$') !~* ('\m(ltd|limited|pvt|company|enterprises?|construction|traders?|jv|consult\w*|associates?|bureau|'
                                                              || 'international|group|firm|agency|foundation|institute|university|bank|society|trust|'
                                                              || 'department|directorate|ministry|authority|board|council|government|gob|project|ngo|'
                                                              || 'services?|solutions?|centre|center|corporation|partners)\M'))
    or t ~* '\m(consultant|specialist|expert|adviser|advisor|officer|engineer|architect|assistant|auditor|coordinator)\M[^()]*\(\s*(mr|mrs|ms|dr|md|mohammad|muhammad|mohammed)\M'
    or t ~* '(^|[,(&:;]|\mand)\s*(mohammad|mohammed|muhammad|mohd)\s+[a-z]+(\s|[,)]|$)'
       and t !~* '\m(road|bari|para|school|college|madrasa|mosque|masjid|hall|bridge|market|bazar|hospital|university|pur|nagar|ganj)\M'
    -- (third independent check of R1: names with no honorific and no Mohammad) an individual's or a
    -- single-source contract one of whose parts - between a code's colon, brackets, commas or
    -- dashes - reads as a person's name: "PMU-S-286: <FULL NAME>", "Sr. <name>"
    or (coalesce(method, '') ~* '(individual|\mics?\M|\mindv\M|single source|direct|consultant)'
        and exists (select 1 from regexp_split_to_table(t, '\s*([:;()\[\]|,]|--|\s[-–]\s)\s*') s(seg) where etl.person_name_shaped(s.seg)))
    -- a post with the person hired for it in closing brackets, whatever the method ("S-41/2: RESIDENT
    -- COURT EXPERT (<initials> <NAME>)", Least Cost Selection)
    or (t ~* '\m(experts?|consultants?|specialists?|advis[eo]rs?|officers?|engineers?|managers?|coordinators?|leaders?|accountants?|auditors?|economists?|analysts?)\M[^()]*\([^()]+\)\s*$'
        and etl.person_name_shaped(substring(t from '\(\s*([^()]+?)\s*\)\s*$')))
    -- an international or national expert named before the subject: "INT'L:<NAME> -- <subject>",
    -- "NAT'L:<NAME>-<SUBJECT>" (second independent check of the stage-1 fixes, 12 Dec 2026: four
    -- single-source contracts showed the person as their package number)
    or t ~* '^\s*(int|nat)''?l\s*:\s*[a-z]+(\s+[a-z.]+){1,3}\s*(--|$)'
    or etl.person_name_shaped(substring(t from '(?i)^\s*(?:int|nat)''?l\s*:\s*([a-z][a-z. ]+?)\s*-'))
    -- "Contract of <Name> for a period of …", "Agreement with <Name> as …" (second check of the
    -- stage-1 fixes: an individual consultant's contract)
    or (t ~* '^\s*(the\s+)?(contract|agreement)\s+(of|with)\s+[a-z]'
        and (etl.person_name_shaped(btrim(regexp_replace(substring(t from '(?i)^\s*(?:the\s+)?(?:contract|agreement)\s+(?:of|with)\s+(.*)$'),
                                                         '(\s+(for|as|to|on|in|from|at|under|vide|dated)\M|\s*[,;(]).*$', '', 'i'), ' .'))
             or (coalesce(method, '') ~* '(individual|\mics?\M|\mindv\M|single source|direct|consultant)'
                 and etl.western_name_shaped(btrim(regexp_replace(substring(t from '(?i)^\s*(?:the\s+)?(?:contract|agreement)\s+(?:of|with)\s+(.*)$'),
                                                                  '(\s+(for|as|to|on|in|from|at|under|vide|dated)\M|\s*[,;(]).*$', '', 'i'), ' .')))))
    -- (independent check of the stage-1 fixes, 11 Dec 2026) an individual's contract titled by the
    -- post and the person, a name of any origin: "Financial Consultant: <First Last>"
    or (coalesce(method, '') ~* '(individual|\mics?\M|\mindv\M|single source|direct|consultant)'
        and t ~* '^[^:]*\m(consultants?|specialists?|experts?|advis[eo]rs?|officers?|engineers?|managers?|coordinators?|accountants?|auditors?|economists?|analysts?|architects?|planners?|leaders?|assistants?)\M[^:]*:'
        and etl.western_name_shaped(substring(t from ':\s*([^:]+?)\s*$')))
    -- a contract's description naming the supplier's proprietor ("… of the one part and Md. <Name>,
    -- <village>"), or opening with a person in brackets ("(<Name>) Director, <institute>"): second
    -- check of the stage-1 fixes, B-12460 and B-15468
    or t ~* '\mof\s+the\s+(one|first)\s+part\M.*\mand\s+(mr|mrs|ms|miss|dr|md|engr|prof)\.?\s+[a-z]'
    or etl.person_name_shaped(substring(t from '^\s*\(\s*([A-Za-z][A-Za-z. ]+?)\s*\)'))
    -- "<Name> is recommended by evaluation committee …", "<Name> has been selected …", "<Name> has
    -- signed Draft Negotiated Contract …" (second check of the stage-1 fixes)
    or (t ~ '^\s*[A-Z][A-Za-z.'']*(\s+[A-Z][A-Za-z.'']*){1,4}\s+((is|has been|was)\s+(recommended|selected|appointed)|(has\s+)?(signed|accepted))\M'
        and (etl.person_name_shaped(substring(t from '^\s*(.*?)\s+(?:(?:is|has been|was)\s+(?:recommended|selected|appointed)|(?:has\s+)?(?:signed|accepted))'))
             or (coalesce(method, '') ~* '(individual|\mics?\M|\mindv\M|single source|direct|consultant)'
                 and etl.western_name_shaped(substring(t from '^\s*(.*?)\s+(?:(?:is|has been|was)\s+(?:recommended|selected|appointed)|(?:has\s+)?(?:signed|accepted))')))))
    -- "A new contract has been awarded to <Initials> <Name> under …"
    or (t ~* '\m(awarded|signed|issued)\s+(to|with)\s+'
        -- (the words after "to" up to the next link word or mark; PostgreSQL's regular expressions
        -- take the greediness of the whole from its first quantifier, so in two steps)
        and etl.person_name_shaped(btrim(regexp_replace(substring(t from '(?i)\m(?:awarded|signed|issued)\s+(?:to|with)\s+(.*)$'),
                                                        '(\s+(under|for|as|to|on|in|from|at|vide)\M|\s*[,;(]).*$', '', 'i'), ' .'))),
    false)
$$;

-- A firm's representative printed before the firm ("<Name>, Senior Consultant, <Firm>, Inc.",
-- "Mr. <Name>, <FIRM>", "<Name>, Managing Director <Firm> Ltd": independent check of the stage-1
-- fixes, 11 Dec 2026) is a private person: the firm part only, and nothing when no firm follows
-- ("<Name>, Design Director"). Any other name is returned as it is.
create or replace function etl.firm_part(name text) returns text
language sql immutable parallel safe as $$
  select case
    when p1 is null or rest is null then name
    -- "Mr. <Name>, <FIRM>" (not "Mr. <Name> Director, …": the existing rule of firm_name_shown1)
    when p1 ~* '^\s*(mr|mrs|ms|miss|dr|engr|prof)\.?\s+[a-z]'
     and p1 !~* '\m(directors?|consultants?|managers?|chairman|proprietor|ceo|representative|partners?|president|officers?|engineers?|md|owner|head|rector)\M'
      then nullif(btrim(regexp_replace(rest,
             '^\s*((senior|junior|chief|managing|executive|deputy|assistant|design|general|country|sales|technical|team|lead|authori[sz]ed)\s+){0,2}'
             || '(director|consultant|manager|chairman|proprietor|ceo|representative|partner|president|officer|engineer|md|owner|head|rector)\M\s*', '', 'i'), ' ,;:-'), '')
    -- "<Name>, <post> [,] <firm>"
    when (etl.person_name_shaped(p1) or etl.western_name_shaped(p1))
     and rest ~* ('^\s*((senior|junior|chief|managing|executive|deputy|assistant|design|general|country|sales|technical|team|lead|authori[sz]ed)\s+){0,2}'
                  || '(director|consultant|manager|chairman|proprietor|ceo|representative|partner|president|officer|engineer|md|owner|head|rector)\M')
      then nullif(btrim(regexp_replace(rest,
             '^\s*((senior|junior|chief|managing|executive|deputy|assistant|design|general|country|sales|technical|team|lead|authori[sz]ed)\s+){0,2}'
             || '(director|consultant|manager|chairman|proprietor|ceo|representative|partner|president|officer|engineer|md|owner|head|rector)\M\s*', '', 'i'), ' ,;:-'), '')
    else name end
  from (select nullif(split_part(name, ',', 1), name) as p1,
               case when position(',' in coalesce(name, '')) > 0 then substr(name, position(',' in name) + 1) end as rest) x
$$;

-- The supplier as shown: each firm of a list ("A LTD; B CONSULTANTS"; a person in the list is
-- left out), the firm part of a representative's line (etl.firm_part), when it reads as a firm
-- (etl.firm_name_shown1).
create or replace function etl.firm_name_shown(name text, method text default null) returns text
language sql immutable parallel safe as $$
  select case
    when coalesce(name, '') !~ ';' then etl.firm_name_shown1(etl.firm_part(name), method)
    -- (a list: the persons in it are left out, the rest is shown when it reads as a firm)
    else etl.firm_name_shown1((select string_agg(f, '; ' order by o) from (
            select btrim(etl.firm_part(btrim(e))) as f, o
              from regexp_split_to_table(name, ';') with ordinality q(e, o)) z
          where f <> '' and not ((etl.names_person(f) or etl.person_name_shaped(f)
                                  or f ~* '^\s*(md|mohammad|mohammed|muhammad|mohd)\M\.?\s*[a-z]')
                                 and etl.firm_name_shown1(f, method) is null)), method) end
$$;

-- A buying office's name, unless it is a person's (second independent check of R1: BPPA's report
-- prints the procuring entity's official in pe_name for 60 reports - "Dr. …", "Md. …, Executive
-- Engineer, LGED, Satkhira" - and the page said "Bought by Prof. Dr. …", with an office named
-- after the person). The agency stays the organisation; a post alone ("Executive Engineer, LGED,
-- Satkhira") names an office and is shown.
-- An official named before the post ("<Name> ID No-602165 Executive Engineer, RHD Road Division,
-- Munshiganj", "<Name>, Project Director (Additional Secretary), …": independent check of the
-- stage-1 fixes, 11 Dec 2026) is shown as the post and office only; a text a part of which is a
-- name after a label ("Tender/Proposal : MD. <NAME>") is no office.
create or replace function etl.office_name_shown(t text) returns text
language sql immutable parallel safe as $$
  with x as (
    select regexp_match(coalesce(t, ''),
             '^(.*?)[\s,;:(-]*\m((?:(?:additional|addl|deputy|assistant|asst|sub[- ]?assistant|senior|executive|superintending|chief|divisional|'
             || 'district|upazila|project|programme|program|company|managing|general|joint|regional|zonal)\.?\s+)*'
             || '(?:engineer|director|secretary|mayor|chairman|officer|manager|commissioner|registrar|administrator|controller|superintendent|'
             || 'principal|head|deputy commissioner|dc|uno|dgm|agm|gm|dmd)\M.*)$', 'i') as m
  ), y as (
    select m, btrim(regexp_replace(coalesce(m[1], ''), '\s*\(?\m(id|emp(loyee)?\s*id)\s*(no)?\W*[0-9]+\)?\s*$', '', 'i'), ' ,;:-') as lead from x
  )
  select case
    when m is not null and lead <> ''
         -- (a name of any shape is not tested here: "Kushtia Sugar Mills, Managing Director" is an office)
         and (etl.names_person(lead) or etl.person_name_shaped(lead)
              or lead ~* '^\s*(md|mohammad|mohammed|muhammad|mohd)\M\.?\s*[a-z]'
              or lead ~* '^\s*(brig(adier)?|gen(eral)?|maj(or)?|col(onel)?|lt|capt(ain)?|cdre|commodore|air\s+cdre|rear\s+admiral|admiral|sqn\s+ldr|wg\s+cdr)\M')
      -- (a post in brackets after the name, "<Name> (Project Director)", loses its closing one)
      then etl.blank(btrim(case when m[2] ~ '\(' then m[2] else regexp_replace(m[2], '\)+\s*\.?\s*$', '') end, ' ,.;:'))
    when etl.names_person(t) or t ~* '^\s*(md|mohammad|mohammed|muhammad|mohd)\M\.?\s*[a-z]'
         -- (third independent check of R1: "<Initials> <name>", no honorific, B-9667)
         or etl.person_name_shaped(t)
         -- (an officer by rank and name: "Brig. Gen (Rtd.) Md. <Name>, ndc PEngg."; second check
         -- of the stage-1 fixes, B-11873)
         or (t ~* '^\s*(brig(adier)?|gen(eral)?|maj(or)?|col(onel)?|lt|capt(ain)?|cdre|commodore|air\s+cdre|rear\s+admiral|admiral|sqn\s+ldr|wg\s+cdr)\M'
             and t ~* '\m(md|mohammad|mohammed|muhammad|mohd|abdul|abdur|rtd|retd|ndc|psc|afwc)\M')
         or exists (select 1 from regexp_split_to_table(t, '\s*:\s*') s(seg) where s.seg <> btrim(t) and (etl.names_person(s.seg) or etl.person_name_shaped(s.seg)))
      then null
    else etl.blank(t) end
  from y
$$;

-- Text that is a letter, not a title (independent check of R1): BPPA's award notices put the whole
-- notification letter in reference_description - the addressee and their address, the body, the
-- signing official with a mobile number and a personal email. True for an email address, a phone
-- number, the letter's address lines and formulas, or text the reader could not decode ("??????").
create or replace function etl.letter_text(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(
       t ~* '[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+'
    or t ~ '\+\s?88'
    or t ~ '(^|[^0-9])01[3-9][0-9]{2}[-\s]?[0-9]{3}[-\s]?[0-9]{3}([^0-9]|$)'
    -- (a number of six digits or more after it: not "Cell phone-02, Tablet-02")
    or t ~* '\m(ph|phone|tel|telephone|mobile|cell|fax|contact no)\.?\s*[:#.\-]?\s*\+?[0-9][0-9 \-]{5,}[0-9]'
    -- (an address line "To:", "Ref.:", "Sub:", "Dear Sir"; not "SUB-PKG G-6.4", "Sub soil investigation")
    or t ~* '^\s*((to|ref|sub|subject|memo)\s*[:.#]|dear\s+(sir|madam|concern))'
    or t ~* '\m(this is to notify|you are (thus |hereby )?(requested|awarded|notified)|your (tender|proposal|bid|offer|quotation)s?\M|accept in writing|yours (sincerely|faithfully))'
    or t ~* '\m(house|road|flat)\s*(no\.?)?\s*#'
    or t ~ '\?{4,}',
    false)
$$;

-- An award's title from text that may be a letter (BPPA notices, reports): the text itself when it
-- reads as a title (no letter, at most 300 characters), else the first quoted item of the letter
-- ("… your tender for ‘Procurement of 02 Bulk Carriers …’ …") that reads as one (at most 255 characters, the regex limit), else NULL.
create or replace function etl.award_title(t text) returns text
language sql immutable parallel safe as $$
  select case
    when etl.blank(t) is null then null
    when length(t) <= 300 and not etl.letter_text(t) then etl.clean_title(t)
    else (select etl.clean_title(q[1]) from regexp_matches(t, '[‘“"]([^‘’“”"]{15,255})[’”"]', 'g') q
           where not etl.letter_text(q[1]) limit 1)
  end
$$;

-- Whether a district or upazila relief office's notice is a record (independent check of R1): a
-- relief programme's notice or one about a work, but never a staff matter (a named person's
-- passport clearance, joining letter, transfer, leave or Hajj; a family's cash grant after a
-- death) nor office business (office orders, tag-officer lists, meeting minutes, training,
-- attendance, committees, the economic value of rice and wheat, an auction) unless it allocates
-- (বরাদ্দ: "দুর্গাপূজা উপলক্ষ্যে ত্রাণ কার্য (চাল) উপ-বরাদ্দ" is a relief allocation).
-- Nor an office's own procurement notice - a tender, a quotation, a schedule sale, a contractors'
-- lottery or a tender evaluation meeting (second independent check of R1: "এইচবিবি সিডিউল বিক্রয়ের
-- নোটিশ" read "Ordered" and "Allocation ordered"): it is not an allocation order, and a notice is
-- not the tender itself (e-GP publishes the office's tenders).
create or replace function etl.relief_notice_kept(t text, is_relief bool) returns bool
language sql immutable parallel safe as $$
  select coalesce(
    etl.bn_fold(t) !~ etl.bn_fold('(জনাব|নিহত|পাসপোর্ট|এনওসি|অনাপত্তি|যোগদান|বদলি|ছুটি|হজ্জ|হজ্ব|হজ পালন)')
    and etl.bn_fold(t) !~ etl.bn_fold('(দরপত্র|টেন্ডার|কোটেশন|সিডিউল|শিডিউল|দর প্রস্তাব|দরপ্রস্তাব|লটারি|লটারী)')
    and t !~* '\m(tenders?|quotations?|rfq|schedule)\M'
    and (etl.bn_fold(t) !~ etl.bn_fold('(অফিস আদেশ|ট্যাগ অফিসার|কার্যবিবরণী|প্রশিক্ষণ|কর্মশালা|উপস্থিত|কমিটি গঠন|যাচাই কমিটি|তদারকি ও সমন্বয়|অর্থনৈতিক মূল্য|তথ্য প্রেরণ|গির্জা|নিলাম)')
         or etl.bn_fold(t) ~ etl.bn_fold('বরাদ্দ'))
    and (is_relief or etl.work_type(t, null) <> 'other'),
    false)
$$;

-- The approved period printed after an ADP project's name in the ADP / RADP books
-- ("… (01/07/2020 - 30/06/2024) অনুমোদিত", digits Latin or Bangla): start and end. NULLs when there
-- is none or a date is not real.
create or replace function etl.adp_period(t text, out starts date, out ends date)
language plpgsql immutable parallel safe as $f$
declare m text[];
begin
  m := regexp_match(translate(coalesce(t, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
                    '\(\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*-\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*\)');
  if m is null then return; end if;
  begin
    starts := make_date(m[3]::int, m[2]::int, m[1]::int);
    ends := make_date(m[6]::int, m[5]::int, m[4]::int);
  exception when others then starts := null; ends := null; return;
  end;
  if ends < starts or starts < date '1971-01-01' or ends > date '2100-01-01' then starts := null; ends := null; end if;
end $f$;

-- A date printed month first ("4/12/2022" = 12 April 2022: DDM's lists); NULL when not real.
create or replace function etl.mdy_date(t text) returns date
language plpgsql immutable parallel safe as $f$
declare m text[];
begin
  m := regexp_match(btrim(coalesce(t, '')), '^(\d{1,2})/(\d{1,2})/(\d{4})$');
  if m is null then return null; end if;
  return make_date(m[3]::int, m[1]::int, m[2]::int);
exception when others then return null;
end $f$;

-- A month printed as "JUL-76" / "JAN-26" in the agency lists: the first day of it. Two-digit years
-- up to 40 are this century, the rest the last one (the lists run from 1960 to 2030).
create or replace function etl.mon_yy(t text) returns date
language plpgsql immutable parallel safe as $f$
declare m text[]; y int; mo int;
begin
  m := regexp_match(upper(btrim(coalesce(t, ''))), '^([A-Z]{3})-(\d{2})$');
  if m is null then return null; end if;
  mo := (strpos('JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC', m[1]) + 2) / 3;
  if mo = 0 or (strpos('JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC', m[1]) - 1) % 3 <> 0 then return null; end if;
  y := m[2]::int;
  y := case when y <= 40 then 2000 + y else 1900 + y end;
  return make_date(y, mo, 1);
end $f$;

-- "06 Nov 2012 — 30 Sep 2018" (ERD AIMS): start and end; NULLs when either is missing.
create or replace function etl.aims_period(t text, out starts date, out ends date)
language plpgsql immutable parallel safe as $f$
declare m text[];
begin
  m := regexp_match(coalesce(t, ''), '(\d{1,2} [A-Za-z]{3} \d{4})\s*[—–-]\s*(\d{1,2} [A-Za-z]{3} \d{4})');
  if m is null then return; end if;
  begin
    starts := to_date(m[1], 'DD Mon YYYY'); ends := to_date(m[2], 'DD Mon YYYY');
  exception when others then starts := null; ends := null;
  end;
end $f$;

-- Procurement group as the development banks print it -> works / goods / services.
create or replace function etl.bank_nature(t text) returns text
language sql immutable parallel safe as $$
  select case when t ~* '^(cw|works?|civil works)' then 'works'
              when t ~* '^(go|goods)' then 'goods'
              when t ~* '^(cs|nc|consult|non-consult|services?)' then 'services' end $$;

-- ------------------------------------------------------------------------------------------
-- Method 3 (docs/LOCATE.md "Named institution"): the institution(s) a title names as the place of
-- the work. etl.site_phrase(t) returns one row per distinct institution (kind + core), in the
-- order they are written:
--   inst_name  the phrase as written ("Rampur Govt. Primary School")
--   inst_type  school_primary | school_secondary | school | school_college | college |
--              medical_college | madrasa | mosque | eidgah | graveyard | temple | church | pagoda |
--              market | growth_centre | ghat | uhc | community_clinic | fwc | hospital |
--              up_office | upazila_complex | cyclone_shelter (card K2b; a shelter named after
--              the school it stands in - "Rampur High School Flood Shelter", "Rampur GPS cum
--              Cyclone Shelter", "Monkhali Cyclone Shelter cum Primary School" - is the school)
--   core       the name without its kind and generic words ("Rampur"); never empty (an empty core,
--              "Adarsha High School", gives no row)
--   core_norm  public.dm_norm(core)
-- A kind word whose phrase is part of a road's, canal's or route's name is a landmark, not the
-- site, and gives no row: names etl.strip_road_names cuts out, a phrase followed before the next
-- comma or bracket by road / bridge / culvert / drain / khal …, a phrase after "road" / "from" /
-- "to" / "via" in its clause. The name is read backwards from the kind word over at most six words,
-- stopping at a verb or preposition (of, at, in, under, for, construction, repair …), a number, a
-- comma or bracket. Village, union and ward are the words the title gives after "Vill" /
-- before or after "Union" / after "Ward" (null when it gives none).
-- Tuned on etl/build/fixtures/site_phrase_labels.tsv (scored by test_locate_fixtures.sh); never on
-- site_phrase_holdout.tsv.
-- The words a works title (and a gazetteer name) uses for a disaster shelter (card K2b, kind
-- cyclone_shelter): cyclone shelter / centre and the spellings titles use ("Cyclon", "Chayclon",
-- "Selter", "Shalter"), a flood or (multipurpose) disaster shelter, "Ashroy Kendro"; Bangla
-- ঘূর্ণিঝড় / বন্যা / দুর্যোগ / বহুমুখী আশ্রয়কেন্দ্র and সাইক্লোন শেল্টার. Never a bare "shelter": a passenger
-- shelter, a "shelter home" or the Mujib Borsho shelter (housing) project are no cyclone shelter;
-- never আশ্রয়ণ (that housing project) either: আশ্রয়কেন্দ্র needs its কেন্দ্র. Bangla folded (etl.bn_fold).
create or replace function etl.site_shelter_re(bangla bool) returns text language sql immutable parallel safe as $re$
  select case when bangla then etl.bn_fold('(?:বহুমুখী\s*)?(?:ঘূর্ণিঝড়\s*|দুর্যোগ\s*|বন্যা\s*)?আশ্রয়\s*কেন্দ্র|সাইক্লোন\s*(?:শেল্টার|সেল্টার)')
         else '(?:multi[\s-]*purpose\s+)?(?:(?:cyclone|cyclon|cyeclone|syclone|chayclon|chyclone)\s+(?:shel+ter|sel+ter|shal+ter|cent(?:er|re))'
              || '|(?:disaster|flood)\s+(?:shel+ter|sel+ter|shal+ter)|multi[\s-]*purpose\s+(?:shel+ter|sel+ter|shal+ter)'
              || '|(?:ashroy|asroy|ashray|asray|ashrayan|asrayan)\s+kendr[oa])s?' end $re$;

create or replace function etl.site_kind_re() returns text language sql immutable parallel safe as $re$
  select '(?:'
    -- longest first; each alternative's kind is read again by etl.site_kind_of
    || '(?:high\s+)?school\s*(?:and|&|n)\s*(?:bm\s+|business\s+management\s+)?college|s\s*&\s*c\M|'
    || 'medical\s+college\s+hospital|medical\s+college|'
    || etl.site_shelter_re(false) || '|'
    || 'college|'
    || '(?:govt\.?|government|reg(?:istere)?d?\.?|non[\s-]*govt\.?|community|satellite)?\s*(?:primary|pry\.?|prim\.?|prymary|primery)\s+(?:school|sch\.?|bidyalay[a]?)|g\.?\s?p\.?\s?s\.?|r\.?\s?n\.?\s?g\.?\s?p\.?\s?s\.?|'
    || '(?:junior\s+)?(?:high|secondary)\s+(?:school|sch\.?|madrasa[h]?|madrasha[h]?)|j\.?\s?h\.?\s?school|'
    || '(?:school|bidyalay[a]?|biddyalay[a]?|bidyaniketan|biddyaniketan|bidyapith|biddyapith|biddapith|vidyapith|academy)|'
    || '(?:dakhil|alim|fazil|kamil|ebtedayee|ebtedaye|ibtedayee|hafizia|qawmi|kowmi)?\s*(?:madrasa[h]?|madrasha[h]?|madrsa|madrassa[h]?|madrasa-e-\w+)|'
    || '[jz]am(?:e|ey|i|a)?[\s\-]*(?:e[\s\-]*)?(?:mosque|masque|mos?jid|masjid)|mosque|masque|masjid|mos?jid|moszid|'
    || 'eid[\s\-]*g[a]?h?a?h|idgah|eidgha|'
    || 'graveyard|grave\s+yard|cemetery|goro?sthan|gorosthan|kabarsthan|kabarstan|kob[oa]ro?st?h?an|gono\s*kob[oa]r|'
    || 'mandir|mondir|temple|puja\s+mandap|puja\s+mondop|shmashan|shasan|shosan|sosan|mohas[h]?os[h]?[ao]n|crematorium|crematory|'
    || 'church|pagoda|kyang|buddhist\s+vihara|'
    || 'growth\s+cent(?:er|re)|'
    || 'hat\s*-?\s*bazar|bazar|bazaar|haat|hat|market|'
    || '(?:launch|ferry|kheya|kheyа|boat)?\s*ghat|'
    || '(?:\d+\s*-?\s*bed(?:ded)?\s+)?up[ao]zill?a\s+health\s+complex|u\.?\s?h\.?\s?c\.?|uzhc|'
    || 'community\s+clinic|'
    || '(?:union\s+)?(?:health\s+(?:and|&)\s+)?family\s+welfare\s+cent(?:er|re)|uh\s*&\s*fwc|fwc|'
    || '(?:district|sadar|general|upazila|\d+\s*(?:-\s*)?bed(?:ded)?)?\s*hospital|'
    || 'union\s+parishad(?:\s+(?:complex|bhaban|bhabon|office))?|u\.?\s?p\.?\s+(?:office|complex|bhaban|bhabon)|'
    || 'upazila\s+(?:parishad\s+)?complex|'
    || 'উচ্চ\s+বিদ্যালয়|মাধ্যমিক\s+বিদ্যালয়|প্রাথমিক\s+বিদ্যালয়|বিদ্যালয়|স্কুল\s+(?:ও|এন্ড)\s+কলেজ|কলেজ|মাদ্রাসা|মাদরাসা|মসজিদ|ঈদগাহ|ইদগাহ|কবরস্থান|গোরস্থান|মন্দির|শ্মশান|গির্জা|বাজার|হাট|ঘাট|কমিউনিটি\s+ক্লিনিক|স্বাস্থ্য\s+কমপ্লেক্স|হাসপাতাল|ইউনিয়ন\s+পরিষদ|'
    || etl.site_shelter_re(true)
    || ')' $re$;

-- The kind phrase that starts a text (lower case, Bangla folded with etl.bn_fold), or null. The
-- same phrases as etl.site_kind_re, cut into small patterns chosen by the first letters: PostgreSQL
-- keeps only 32 compiled expressions, and recompiling the one large pattern for every title cost
-- about 20 ms (measured 12 Dec 2026: etl.site_phrase went from 18 to under 2 ms a title).
create or replace function etl.site_kind_at(x text) returns text language sql immutable parallel safe as $$
  select (regexp_match(x, '^(' || case
    when x ~ '^[ঀ-৿]' then etl.bn_fold('উচ্চ\s+বিদ্যালয়|মাধ্যমিক\s+বিদ্যালয়|প্রাথমিক\s+বিদ্যালয়|বিদ্যালয়|স্কুল\s+(?:ও|এন্ড)\s+কলেজ|কলেজ|মাদ্রাসা|মাদরাসা|মসজিদ|ঈদগাহ|ইদগাহ|কবরস্থান|গোরস্থান|মন্দির|শ্মশান|গির্জা|বাজার|হাট|ঘাট|কমিউনিটি\s+ক্লিনিক|স্বাস্থ্য\s+কমপ্লেক্স|হাসপাতাল|ইউনিয়ন\s+পরিষদ|' || etl.site_shelter_re(true))
    when x ~ '^(cyc|syc|chayc|chyc|multi|disas|flood|ashr|asr)' then etl.site_shelter_re(false)
    when x ~ '^(sch|hig|sec|jun|j\.|jh|pri|pry|gov|reg|non|com|sat|g\.|gps|r\.|rng|bid|vid|aca|s\s*&)' then
      '(?:high\s+)?school\s*(?:and|&|n)\s*(?:bm\s+|business\s+management\s+)?college|s\s*&\s*c\M|'
      || '(?:govt\.?|government|reg(?:istere)?d?\.?|non[\s-]*govt\.?|community|satellite)?\s*(?:primary|pry\.?|prim\.?|prymary|primery)\s+(?:school|sch\.?|bidyalay[a]?)|'
      || 'g\.?\s?p\.?\s?s\.?|r\.?\s?n\.?\s?g\.?\s?p\.?\s?s\.?|'
      || '(?:junior\s+)?(?:high|secondary)\s+(?:school|sch\.?|madrasa[h]?|madrasha[h]?)|j\.?\s?h\.?\s?school|'
      || 'school|bidyalay[a]?|biddyalay[a]?|bidyaniketan|biddyaniketan|bidyapith|biddyapith|biddapith|vidyapith|academy|community\s+clinic'
    when x ~ '^(med|col)' then 'medical\s+college\s+hospital|medical\s+college|college'
    when x ~ '^(dak|ali|faz|kam|ebt|ibt|haf|qaw|kow|mad)' then
      '(?:dakhil|alim|fazil|kamil|ebtedayee|ebtedaye|ibtedayee|hafizia|qawmi|kowmi)?\s*(?:madrasa[h]?|madrasha[h]?|madrsa|madrassa[h]?|madrasa-e-\w+)'
    when x ~ '^(jam|zam|mos|mas|moj)' then '[jz]am(?:e|ey|i|a)?[\s\-]*(?:e[\s\-]*)?(?:mosque|masque|mos?jid|masjid|mojid)|mosque|masque|masjid|mos?jid|mojid|moszid'
    when x ~ '^(eid|idg)' then 'eid[\s\-]*g[a]?h?a?h|idgah|eidgha'
    when x ~ '^(gra|gor|kab|kob|gon|cem)' then 'graveyard|grave\s+yard|cemetery|goro?sthan|gorosthan|kabarsthan|kabarstan|kob[oa]ro?st?h?an|gono\s*kob[oa]r'
    when x ~ '^(man|mon|tem|puj|shm|sha|sho|sos|moh|cre)' then 'mandir|mondir|temple|puja\s+mandap|puja\s+mondop|shmashan|shasan|shosan|sosan|mohas[h]?os[h]?[ao]n|crematorium|crematory'
    when x ~ '^(chu|pag|kya|bud)' then 'church|pagoda|kyang|buddhist\s+vihara'
    when x ~ '^(gro|hat|baz|haa|mar)' then 'growth\s+cent(?:er|re)|hat\s*-?\s*bazar|bazar|bazaar|haat|hat|market'
    when x ~ '^(lau|fer|khe|boa|gha)' then '(?:launch|ferry|kheya|boat)?\s*ghat'
    when x ~ '^(upa|upo|uzh|u\.|uh|uni|hea|fam|fwc|dis|sad|gen|hos|[0-9])' then
      '(?:\d+\s*-?\s*bed(?:ded)?\s+)?up[ao]zill?a\s+health\s+complex|u\.?\s?h\.?\s?c\.?|uzhc|'
      || '(?:union\s+)?(?:health\s+(?:and|&)\s+)?family\s+welfare\s+cent(?:er|re)|uh\s*&\s*fwc|fwc|'
      || '(?:district|sadar|general|upazila|\d+\s*(?:-\s*)?bed(?:ded)?)?\s*hospital|'
      || 'union\s+parishad(?:\s+(?:complex|bhaban|bhabon|office))?|u\.?\s?p\.?\s+(?:office|complex|bhaban|bhabon)|'
      || 'upazila\s+(?:parishad\s+)?complex'
    else 'x\A' end || ')(?![a-z])'))[1] $$;

-- (LIKE, not regular expressions: PostgreSQL keeps 32 compiled expressions, and evicting the large
-- kind pattern of etl.site_kind_re at every word made etl.site_phrase forty times slower)
create or replace function etl.site_kind_of(k text) returns text language sql immutable parallel safe as $$
  select case
    when x like '%সাইক্লোন%' or x like '%শেল্টার%' or x like '%সেল্টার%' or (x like '%আশ্র%' and x like '%কেন্দ্র%') then 'cyclone_shelter'
    when x like '%স্কুল%কলেজ%' then 'school_college'
    when x like '%উচ্চ%' or x like '%মাধ্যমিক%' then 'school_secondary'
    when x like '%প্রাথমিক%' then 'school_primary'
    when x like '%বিদ্যাল%' then 'school'
    when x like '%কলেজ%' then 'college'
    when x like '%মাদ্রাসা%' or x like '%মাদরাসা%' then 'madrasa'
    when x like '%মসজিদ%' then 'mosque'
    when x like '%ঈদগাহ%' or x like '%ইদগাহ%' then 'eidgah'
    when x like '%কবরস্থান%' or x like '%গোরস্থান%' then 'graveyard'
    when x like '%মন্দির%' or x like '%শ্মশান%' then 'temple'
    when x like '%গির্জা%' then 'church'
    when x like '%বাজার%' or x like '%হাট%' then 'market'
    when x like '%ঘাট%' then 'ghat'
    when x like '%কমিউনিটি%' then 'community_clinic'
    when x like '%স্বাস্থ্য%' then 'uhc'
    when x like '%হাসপাতাল%' then 'hospital'
    when x like '%ইউনিয়ন%' then 'up_office'
    when x like '%clon%' or x like '%shel%ter%' or x like '%sel%ter%' or x like '%shal%ter%' or x like '%kendr%' then 'cyclone_shelter'
    when x like '%school%college%' or x like 's%&%c' then 'school_college'
    when x like '%medical%college%hospital%' then 'hospital'
    when x like '%medical%college%' then 'medical_college'
    when x like '%college%' then 'college'
    when x like '%primary%' or x like '%pry%' or x like '%prim%' or x like '%prymary%' or x like '%primery%'
         or translate(x, '. ', '') in ('gps', 'rngps') then 'school_primary'
    when (x like '%high%' or x like '%secondary%') and x like '%madras%' then 'madrasa'
    when x like '%high%' or x like '%secondary%' or translate(x, '. ', '') like 'jhschool%' then 'school_secondary'
    when x like '%madras%' or x like '%madrsa%' then 'madrasa'
    when x like '%school%' or x like '%bidya%' or x like '%biddya%' or x like '%biddapith%' or x like '%vidyapith%'
         or x like '%academy%' then 'school'
    when x like '%mosque%' or x like '%masque%' or x like '%masjid%' or x like '%mosjid%' or x like '%mojid%' or x like '%moszid%' then 'mosque'
    when x like 'eid%' or x like 'idgah%' then 'eidgah'
    when x like '%grave%' or x like '%cemetery%' or x like '%gorosthan%' or x like '%gorsthan%' or x like '%kabar%' or x like '%kobor%' or x like '%kobar%' then 'graveyard'
    when x like '%mandir%' or x like '%mondir%' or x like '%temple%' or x like '%puja%' or x like '%shmashan%'
         or x like '%shasan%' or x like '%shosan%' or x like 'sosan%' or x like '%os%on' or x like '%cremator%' then 'temple'
    when x like '%church%' then 'church'
    when x like '%pagoda%' or x like '%kyang%' or x like '%vihara%' then 'pagoda'
    when x like '%growth%' then 'growth_centre'
    when x like '%bazar%' or x like '%bazaar%' or x like 'haat%' or x like 'hat%' or x like '%market%' then 'market'
    when x like '%ghat%' then 'ghat'
    when x like '%health%complex%' or translate(x, '. ', '') in ('uhc', 'uzhc') then 'uhc'
    when x like '%community%clinic%' then 'community_clinic'
    when x like '%family%welfare%' or x like '%fwc%' then 'fwc'
    when x like '%hospital%' then 'hospital'
    when x like '%union%parishad%' or translate(x, '. ', '') like 'up%' then 'up_office'
    when x like '%upazila%' then 'upazila_complex'
  end
  from (select lower(etl.bn_fold(k)) as x) v $$;

-- The words that are not a name: kinds, generic words, titles and places' tiers.
create or replace function etl.site_generic_words() returns text[] language sql immutable parallel safe as $$
  select array['govt', 'government', 'gov', 'model', 'pilot', 'girl', 'girls', 'boys', 'balika', 'balak', 'balok', 'mohila', 'mahila', 'women', 'womens', 'jame', 'jam', 'zam', 'jamey', 'jami', 'jamia', 'jome', 'zame', 'e', 'high', 'adarsha', 'adarsho', 'adarsa', 'ideal', 'central', 'kendrio', 'kendriya', 'kendriyo', 'madda', 'moddho', 'paura', 'pourashava', 'pourasava', 'secondary', 'degree', 'junior', 'jr', 'primary', 'pry', 'registered', 'regd', 'reg', 'non', 'technical', 'dakhil', 'alim', 'fazil', 'kamil', 'ebtedayee', 'ibtedayee', 'hafizia', 'qawmi', 'kowmi', 'senior', 'sarbojonin', 'sarbojanin', 'old', 'village', 'adorsho', 'adarsa', 'sador', 'shodor', 'beded', 'cow', 'gorur', 'pashu', 'speedboat', 'launch', 'ferry', 'kheya', 'boat', 'police', 'divisional', 'সরকারি', 'সরকারী', 'উচ্চ', 'নিম্ন', 'মাধ্যমিক', 'প্রাথমিক', 'রেজিঃ', 'বেসরকারি', 'জামে', 'কেন্দ্রীয়', 'বালিকা', 'বালক', 'মডেল', 'আদর্শ', 'দাখিল', 'আলিম', 'ফাজিল', 'কামিল', 'এবতেদায়ী', 'ইবতেদায়ী', 'হাফিজিয়া', 'কওমি', 'সার্বজনীন', 'পাইলট', 'ও', 'district', 'zila', 'zilla', 'sadar', 'general', 'upazila', 'upazilla', 'union', 'parishad', 'health', 'complex', 'community', 'family', 'welfare', 'centre', 'center', 'bedded', 'bed', 'medical', 'and', 'n', 's', 'c', 'the', 'no',
               -- (card K2b: the words before a shelter that are not its name - "Two Multipurpose Cyclone
               -- Shelters", "Gainakata IFAD Cyclone Shelter", "RCC WASH Block Cyclone Shelter"; a count,
               -- one to ten in either language, is never a name)
               'multipurpose', 'cyclone', 'disaster', 'বহুমুখী', 'ঘূর্ণিঝড়', 'ifad', 'aided', 'eed', 'lged',
               'rcc', 'wash', 'block',
               'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
               'এক', 'একটি', 'দুই', 'দুইটি', 'দুটি', 'তিন', 'তিনটি', 'চার', 'চারটি', 'পাঁচ', 'পাঁচটি',
               'ছয়', 'ছয়টি', 'সাত', 'সাতটি', 'আট', 'আটটি', 'নয়', 'নয়টি', 'দশ', 'দশটি']::text[] $$;

-- Words common to so many institutions' names that a name made only of them names none in
-- particular: "Bari Jame Mosque" (a homestead's mosque), "Uttar Para", "Pablic Graveyard", "Durga
-- Mondir", "Baitul Noor" (independent check of L2: such cores reached tier A because the gazetteer
-- maps few mosques and temples by name, and their back-test misses were 2-26 km).
create or replace function etl.site_weak_words() returns text[] language sql immutable parallel safe as $$
  select array['bari', 'barir', 'para', 'parar', 'para''s', 'public', 'pablic', 'poblic', 'publik', 'sarkari', 'social', 'samajik',
               'paribarik', 'family', 'durga', 'kali', 'shiv', 'shib', 'shiva', 'siva', 'hari', 'radha', 'krishna', 'gobinda', 'lokkhi',
               'laxmi', 'lakshmi', 'monosha', 'manasa', 'shitola', 'sitala', 'kalibari', 'puja', 'mandap', 'mondop', 'madina', 'modina',
               'medina', 'noor', 'nur', 'nurani', 'baitul', 'bait', 'ul', 'al', 'darul', 'dar', 'uloom', 'ulum', 'islamia', 'islamiya',
               'mohammadia', 'muhammadia', 'mohammadiya', 'ahmadia', 'rahmania', 'quran', 'koran', 'mukarram', 'jamiul', 'jamia',
               'uttar', 'uttor', 'dakshin', 'dakkhin', 'dokkhin', 'dhokkin', 'dakhin', 'purba', 'purbo', 'paschim', 'poschim', 'pashchim',
               'moddho', 'madhya', 'middle', 'north', 'south', 'east', 'west', 'purano', 'puraton', 'old',
               'bazar', 'hat', 'ghat', 'gram', 'village', 'para', 'mohalla', 'mahalla', 'town', 'city', 'shohor', 'kendrio',
               'বাড়ি', 'পাড়া', 'সরকারি', 'দুর্গা', 'কালী', 'শিব', 'পূজা', 'মন্ডপ', 'মদিনা', 'নূর', 'বায়তুল', 'বাইতুল', 'দারুল', 'ইসলামিয়া',
               'উত্তর', 'দক্ষিণ', 'পূর্ব', 'পশ্চিম', 'মধ্য', 'পুরাতন', 'বাজার', 'হাট', 'গ্রাম', 'মহল্লা']::text[] $$;

-- (weak, added by the L2-fix review: the output changed, so the function is dropped first)
drop function if exists etl.site_phrase(text);
create function etl.site_phrase(t text)
returns table (seq int, inst_name text, inst_type text, core text, core_norm text, village text, union_name text, ward text,
               all_items bool, weak bool)
-- (cost and rows tell the planner it is slow and gives few rows: step 36 reads it in parallel)
language plpgsql immutable parallel safe cost 5000 rows 2 as $$
declare
  s text; m text[]; seg text; after text; kind text; ty text; words text[]; w text; name_words text[];
  core_words text[]; tail text; route bool; shared_kind bool := false; occ_w text[]; kre text; items text[]; it text; o_name text[] := '{}'; o_type text[] := '{}'; o_core text[] := '{}'; o_norm text[] := '{}'; mixed bool; ci int; clauses text[]; nxt text[]; i int; j int; clause text; cw text[]; nw int; km text[]; occ_s int[]; occ_e int[]; occ_k text[]; n int := 0; seen text[] := '{}'; key text; vill text; un text; wd text;
  tt text; landmark_seen bool := false; unread bool := false; other_site bool := false; prefix text := ''; pre text; stop_hit text; stop_prev text;
  stop_w constant text[] := array(select etl.bn_fold(x) from unnest(array['of', 'at', 'in', 'under', 'for', 'to', 'from', 'the', 'with', 'by', 'on', 'near', 'beside', 'besides', 'adjacent', 'adj', 'behind', 'front', 'opposite', 'inside', 'within', 'into', 'via', 'construction', 'constructions', 'constructing', 'reconstruction', 'improvement', 'improvment', 'repair', 'repairing', 'repairs', 'renovation', 'rehabilitation', 'extension', 'maintenance', 'development', 'developing', 'supply', 'supplying', 'procurement', 'purchase', 'installation', 'installing', 'painting', 'building', 'buildings', 'bhaban', 'bhabon', 'academic', 'storied', 'storey', 'story', 'floor', 'wall', 'boundary', 'gate', 'toilet', 'toilets', 'latrine', 'room', 'rooms', 'shed', 'hall', 'hostel', 'quarter', 'quarters', 'playground', 'field', 'pond', 'ghat_', 'tubewell', 'tube', 'well', 'drain', 'furniture', 'cum', 'including', 'incl', 'in/c', 'and', '&', 'or', 'also', 'etc', 'vill', 'ward', 'union', 'upazila', 'upazilla', 'thana', 'dist', 'district', 'zila', 'post', 'po', 'ps', 'mouza', 'road', 'part', 'lot', 'package', 'item', 'phase', 'unit', 'no', 'nos', 'sl', 'fy', 'year', 'selected', 'different', 'various', 'existing', 'proposed', 'all', 'each', 'every', 'এর', 'বাংলাদেশ', 'বাংলাদেশে', 'নির্বাচিত', 'বিভিন্ন', 'নির্মাণ', 'নির্মান', 'সংস্কার', 'মেরামত', 'উন্নয়ন', 'পুনর্নির্মাণ', 'প্রাঙ্গণে', 'প্রাঙ্গনে', 'অবস্থিত', 'সংলগ্ন', 'এবং', 'ও', 'হতে', 'থেকে', 'পর্যন্ত', 'রাস্তা', 'সড়ক', 'গ্রামের', 'ইউনিয়নের', 'ইউনিয়ন', 'উপজেলা', 'উপজেলার', 'জেলা', 'ওয়ার্ড', 'নং', 'work', 'works', 'p.o']::text[]) x);
  gen_w constant text[] := array(select etl.bn_fold(x) from unnest(etl.site_generic_words()) x);
  weak_w constant text[] := array(select etl.bn_fold(x) from unnest(etl.site_weak_words()) x);
  -- (compared by consonant skeleton too, so a spelling - "Bitul", "Baitul" - does not decide; only
  -- skeletons of two consonants or more: "al", "ul" would take "Ali")
  weak_k constant text[] := array(select distinct public.dm_skel(x) from unnest(etl.site_weak_words()) x
                                   where x ~ '[a-z]' and length(public.dm_skel(x)) >= 2);
  is_weak bool; o_weak bool[] := '{}';
  near_w constant text[] := array['near', 'beside', 'besides', 'adjacent', 'adj', 'behind', 'front', 'opposite', 'side', 'nearby', 'nearest'];
begin
  if t is null or t !~* '[a-z\u0980-\u09FF]' then return; end if;
  -- road, canal and route names are cut out first ("Karimpur School-Rampur Bazar Road")
  -- (etl.strip_road_names is costly: only where a road's word is written)
  s := ' ' || regexp_replace(case when t ~* '(road|rd\M|highway|expressway|sarak|sharak|project|সড়ক)' then etl.strip_road_names(t) else t end,
                             '[“”"`’'']', '', 'g') || ' ';
  -- Cox's Bazar is a district, not a market; "250 bedded" says nothing of the name
  s := regexp_replace(s, '\mcoxs?\s*bazar\M', ' ', 'gi');
  s := regexp_replace(s, '\m\d+\s*-?\s*bed(?:ded|ed)?\M', ' ', 'gi');
  s := regexp_replace(s, '\.(?=[A-Za-z]{2})', '. ', 'g');
  mixed := t ~ '[a-z]' and t ~ '[A-Z]';
  s := etl.bn_fold(s);
  vill := (regexp_match(t, '\m(?:vill(?:age)?\.?\s*[:\-]?\s*)([A-Z][A-Za-z]+(?:\s+[A-Z][a-z]+)?)', 'i'))[1];
  un := coalesce((regexp_match(t, '\munion\s*[:\-]\s*([A-Z][A-Za-z]+(?:\s+[A-Z][a-z]+)?)', 'i'))[1],
                 (regexp_match(t, '([A-Z][A-Za-z]+(?:\s+[A-Z][a-z]+)?)\s+union\M(?!\s+parishad)', 'i'))[1]);
  un := regexp_replace(un, '^(under|at|of|in|the)\s+', '', 'i');
  -- ("Jame Mosque Union Atghor": the word before "union" is the institution, the union comes after)
  if un ~* '(mosque|masjid|mosjid|school|college|madras\w*|bazar|hat|ghat|mondir|mandir|graveyard|eidgah|parishad|office)$' then
    un := (regexp_match(t, '\munion\s+([A-Z][A-Za-z]+(?:\s+[A-Z][a-z]+)?)', 'i'))[1];
  end if;
  if un ~* '^(under|at|of|in|the|no|and|sadar|pourashava|paurashava|parishad|council|upazila|latitude)(\s|$)' then un := null; end if;
  wd := (regexp_match(t, '\mward\s*(?:no\.?)?\s*[:\-#]?\s*([0-9]{1,2})\M', 'i'))[1];
  -- a second site that is no institution of a kind read here: "… at Chuadanga Sadar Hospital and
  -- (at) the District Seed Certification Agency office" (independent check of L2, P-1976090)
  other_site := exists (
    select 1 from regexp_matches(t, '(?:\mat|(?:hospital|school|college|madras\w*|mosque|masjid|bazar|hat|ghat|clinic|complex|parishad)\s+(?:and|&))\s+(?:the\s+)?((?:[A-Za-z.''-]+\s+){0,6}?(?:office|offices|bhaban|bhabon|godown|warehouse|depot|camp|farm|laboratory|institute|station|centre|center|club))\M', 'gi') om(x)
     where om.x[1] !~* '(school|college|madras|mosque|masjid|hospital|health|clinic|parishad|bazar|market|ghat|mondir|mandir|temple|eidgah|graveyard|upazila|upazilla|union|\mup\M|u\.p|clon|shel+ter|sel+ter|shal+ter)');

  clauses := regexp_split_to_array(s, '[,;:()\[\]{}|/\n]+|\s[-–—]\s|(?<=[a-z]{4})\.\s+(?=[A-Z][a-z]+\s+[a-z])');
  for ci in 1 .. coalesce(array_length(clauses, 1), 0) loop
    clause := clauses[ci];
    -- (the text before this clause, back to the last item mark: "(1) … starting from X to Tanganda
    -- (Noytota mor) Baitulla Jame Mosque" is a drain's end, not the mosque; P-352553)
    if ci > 1 then prefix := prefix || ' ' || clauses[ci - 1]; end if;
    if clause ~* '^\s*(?:[0-9]{1,2}|[a-h]|[ivx]{1,4})\s*[.)]?\s*$' or clause ~* '^\s*(?:[0-9]{1,2}|[a-h]|[ivx]{1,4})\s*[.)]\s' then prefix := ''; end if;
    cw := regexp_split_to_array(btrim(regexp_replace(clause, '\s+', ' ', 'g')), ' ');
    nw := coalesce(array_length(cw, 1), 0);
    continue when nw = 0 or btrim(clause) = '';
    -- every kind word in the clause: (first word, last word, the words)
    occ_s := '{}'; occ_e := '{}'; occ_k := '{}'; occ_w := '{}';
    i := 1;
    while i <= nw loop
      km := array[etl.site_kind_at(lower(array_to_string(cw[i:nw], ' ')))];
      if km[1] is not null and btrim(km[1]) <> '' and etl.site_kind_of(btrim(km[1])) is not null
         and (cw[i] !~ '^[a-z]' or lower(cw[i]) ~ '^(school|college|mosque|masjid|madrasa|madrasha|bazar|hat|ghat|hospital|mandir|mondir|temple|graveyard|eidgah|clinic|cyc|chayc|multi|disas|flood)') then
        occ_s := occ_s || i;
        occ_e := occ_e || (i + coalesce(array_length(regexp_split_to_array(btrim(km[1]), '\s+'), 1), 1) - 1);
        occ_k := occ_k || btrim(km[1]);
        occ_w := occ_w || array_to_string(cw[i:i + coalesce(array_length(regexp_split_to_array(btrim(km[1]), '\s+'), 1), 1) - 1], ' ');
        i := occ_e[array_length(occ_e, 1)] + 1;
      else
        i := i + 1;
      end if;
    end loop;
    for j in 1 .. coalesce(array_length(occ_s, 1), 0) loop
    kind := occ_k[j];
    ty := etl.site_kind_of(kind);
    continue when ty is null;
    -- a shelter named after the school it stands in is the school (card K2b): "Rampur High School
    -- (Multipurpose Cyclone / Flood) Shelter", "Rampur GPS cum Cyclone Shelter" give the school's row
    -- only; "Monkhali Cyclone Shelter cum Primary School" is read with the shelter's name as the school
    -- (the school's own phrase then has no name: "cum" stops it). A shelter after any school of its
    -- clause or of the clauses before it in its item is that school's too: "Gomatoli High School
    -- Category C-4 Cyclone Shelter", "… Secondary School, Sandwip, Chattogram Category C4 Cyclone
    -- Shelter"; a second, separate shelter named after a school so is lost, never misplaced.
    continue when ty = 'cyclone_shelter'
                  and (prefix ~* '(school|college|madras|madrsa|\mgps\M|বিদ্যাল|কলেজ|মাদ্রাসা|মাদরাসা)'
                       or (j > 1 and exists (select 1 from generate_subscripts(occ_k, 1) g where g < j and etl.site_kind_of(occ_k[g]) ~ '(school|college|madrasa)')));
    -- (a lower-case level word between is no occurrence of its own: "cum primary school")
    if ty = 'cyclone_shelter' and j < array_length(occ_s, 1)
       and (occ_s[j + 1] <= occ_e[j] + 2 or (occ_s[j + 1] = occ_e[j] + 3 and lower(cw[occ_e[j] + 1]) ~ '^(cum|kam|কাম)$'))
       and etl.site_kind_of(occ_k[j + 1]) ~ '(school|college|madrasa)' then
      ty := etl.site_kind_of(lower(array_to_string(cw[occ_s[j + 1] - case when occ_s[j + 1] = occ_e[j] + 3 then 1 else 0 end : occ_e[j + 1]], ' ')));
    else
      -- not the head noun when another kind word follows at once ("Shibpur Bazar Jame Mosque"), but a
      -- school followed by its shelter is the school
      continue when j < array_length(occ_s, 1) and occ_s[j + 1] <= occ_e[j] + 2
                    and not (ty ~ '(school|college|madrasa)' and etl.site_kind_of(occ_k[j + 1]) = 'cyclone_shelter');
    end if;
    seg := coalesce(array_to_string(cw[1:occ_s[j] - 1], ' '), '');
    after := coalesce(array_to_string(cw[occ_e[j] + 1:nw], ' '), '');
    -- a place's name: "under Brahmman Bazar Union", "Gazipur Bazar Pourashava"
    continue when ty in ('market', 'growth_centre', 'ghat') and after ~* '^\s*(union|up\M|u\.p|pourashava|paurashava|pourasava|pouroshova|municipality|upazila|upazilla|ward|thana|mouza|village|ইউনিয়ন|পৌরসভা|উপজেলা)';
    -- a landmark: part of a road's (bridge's, drain's …) name, or after "road" / "from" / "to" / "via"
    -- (also a lane, a pond, a crossing named after it, "via", and Bangla "from / to / road / beside";
    -- but a pond right after the kind word is the institution's own, within about 100 m of it:
    -- "Rampur Jame Mosque Pond", "Kali Mondir Pukur" - independent review of L2-fix)
    if after ~* '^\s*(?:[a-z.]+\s+){0,4}(road|rd\.?|rasta|sarak|sharak|connecting|culvert|bridge|box|drain|embankment|khal|canal|railway|station|landfill|grid|terminal|substation|sub-station|power|lane|goli|more\M|mor\M|moor\M|mour\M|chowrasta|chourasta|crossing|intersection|to\s|via\s)'
       or after ~* '^\s*(?:[a-z.]+\s+){1,4}(pond|pukur)'
       or after ~ ('^\s*(?:\S+\s+){0,2}' || etl.bn_fold('(থেকে|হতে|পর্যন্ত|রাস্তা|সড়ক|সংলগ্ন|পাশে|পার্শ্বে|নিকট|কাছে)'))
       or after ~ ('^\s*(?:\S+\s+){1,2}' || etl.bn_fold('পুকুর')) then
      landmark_seen := true;
      continue;
    end if;
    pre := prefix || ' ' || seg;
    tail := substring(pre from '(?i).*\m(?:at|of|in)\s+(.*)$');
    if (pre ~* '\m(road|rd|rasta|sarak|from|via|between|khal|canal)\M' or pre ~ etl.bn_fold('(থেকে|হতে)'))
       and (tail is null or tail ~* '\m(road|rd|rasta|sarak|from|to|via|between|khal|canal)\M') then
      landmark_seen := true;
      continue;
    end if;

    -- the name: up to six words before the kind word, back to a stop word, a number or the clause start
    words := regexp_split_to_array(btrim(regexp_replace(seg, '\s+', ' ', 'g')), ' ');
    name_words := '{}'; route := false; stop_hit := null; stop_prev := null;
    if words is not null and array_length(words, 1) > 0 and btrim(seg) <> '' then
      for i in reverse array_length(words, 1) .. 1 loop
        w := words[i];
        -- "Neazpur UP Office- Hasanhat Bazar": a name ending in a dash is the other end of a route
        if w ~ '[A-Za-z][-–—]$' and lower(w) !~ '^jam-?e-?$' then route := true; exit; end if;
        -- (upper case too: "GARUADANGI & MINAPUR GPS", independent check of L2, P-710841)
        if lower(w) in ('and', '&', 'o', 'ও') and i > 1 and words[i - 1] ~ '^[A-Z][A-Za-z]' and coalesce(array_length(name_words, 1), 0) > 0
           and etl.site_kind_at(lower(words[i - 1])) is null and not (lower(regexp_replace(words[i - 1], '[.\-]+$', '')) = any (stop_w)) then
          shared_kind := true;   -- "Rampur and Karimpur GPS": two schools, one kind word
        end if;
        -- "Khosbash Moheshpur northRngps & Mohidpur GPS": a kind glued to a word is another institution
        if lower(w) in ('and', '&', 'o', 'ও') and i > 1 and words[i - 1] ~* '[a-z]{2}(gps|rngps|school|college|madras\w*|mosque|masjid)\.?$'
           and etl.site_kind_at(lower(words[i - 1])) is null then
          shared_kind := true;
        end if;
        if lower(regexp_replace(w, '[.\-]+$', '')) = any (stop_w) then
          stop_hit := lower(regexp_replace(w, '[.\-]+$', ''));
          stop_prev := case when i > 1 then lower(regexp_replace(words[i - 1], '[.\-]+$', '')) end;
        end if;
        exit when lower(regexp_replace(w, '[.\-]+$', '')) = any (stop_w) or w ~ '^[0-9]' or w ~ '^[-–—.]+$';
        exit when coalesce(array_length(name_words, 1), 0) >= 6;
        exit when mixed and w ~ '^[a-z]' and lower(w) !~ '^(e|jam-?e|bin|bint|ud|uddin|ul|al|o|n|para|pur|bari|bazar|gram|nagar|ganj|gonj|char|tala|tola|danga|kandi|hati|pukur|khali|ghat|hat)$';
        name_words := array_prepend(w, name_words);
      end loop;
    end if;
    if route or exists (select 1 from unnest(name_words) x where x ~ '^[A-Z][a-z]+-[A-Z][a-z]+') then
      landmark_seen := true;
      continue;
    end if;
    -- "near Mirer Hat Bazar", "in front of X College", "Near At X Mosque": a landmark the work is
    -- beside, not its site (independent check of L2: P-1221679, C-338945, P-619978)
    if stop_hit = any (near_w) or (stop_hit in ('at', 'of', 'the', 'to') and stop_prev = any (near_w)) then
      landmark_seen := true;
      continue;
    end if;
    -- "1 Pir Pur 2 Rajar Gaon 3 Rampur 4 Tazpur Primary School", "Dhanshi, Rajatpur, Urkhulia, Fatehpur GPS":
    -- names listed before one kind word are several institutions
    if seg ~ '(^|\s)[0-9]{1,2}\s+[A-Z][A-Za-z]+(\s+[A-Z][A-Za-z]+)*\s+[0-9]{1,2}\s+[A-Z]' then shared_kind := true; end if;
    if ci > 1 and coalesce(array_length(name_words, 1), 0) = coalesce(array_length(regexp_split_to_array(btrim(seg), '\s+'), 1), 0)
       and btrim(clauses[ci - 1]) ~ '^([A-Z][A-Za-z.]*\s*){1,4}$'
       and etl.site_kind_at(lower(btrim(clauses[ci - 1]))) is null
       and not exists (select 1 from regexp_split_to_table(btrim(clauses[ci - 1]), '\s+') x where lower(x) = any (stop_w) or lower(x) = any (gen_w)) then
      shared_kind := true;
    end if;
    core_words := '{}';
    foreach w in array name_words loop
      continue when lower(regexp_replace(regexp_replace(w, '[.\-]+$', ''), '^[.\-]+', '')) = any (gen_w);
      continue when lower(w) ~ '^(jam-?e-?|jame-?e|e-)$';
      core_words := core_words || regexp_replace(regexp_replace(w, '[.\-]+$', ''), '^[.\-]+', '');
    end loop;
    -- "Shrifaltala Junior Secondary Girls School": the level written in the name sets the kind
    -- (independent check of L2, C-714814: a school of no level was matched to a primary school)
    if ty = 'school' and exists (select 1 from unnest(name_words) x where lower(regexp_replace(x, '[.\-]+$', '')) in ('high', 'secondary', 'junior', 'jr', 'উচ্চ', 'মাধ্যমিক', 'নিম্ন')) then
      ty := 'school_secondary';
    elsif ty = 'school' and exists (select 1 from unnest(name_words) x where lower(regexp_replace(x, '[.\-]+$', '')) in ('primary', 'pry', 'প্রাথমিক')) then
      ty := 'school_primary';
    end if;
    if ty in ('market', 'growth_centre') then
      while coalesce(array_length(core_words, 1), 0) > 1 and lower(core_words[array_length(core_words, 1)]) ~ '^(bazar|bazaar|hat|haat|market)$' loop
        core_words := core_words[1:array_length(core_words, 1) - 1];
      end loop;
    end if;
    -- "Upazila Health Complex, Dhunat", "250 bed General Hospital Feni": the place after the kind
    -- (not when the kind ends a longer name: "National Institute of Ophthalmology & Hospital Dhaka" is
    -- not Dhaka General Hospital; found reading 60 accepted matches after the independent check)
    if coalesce(array_length(core_words, 1), 0) = 0 and ty in ('uhc', 'hospital', 'fwc', 'upazila_complex', 'community_clinic')
       and seg !~* '(&|\mand)\s*$' then
      nxt := regexp_split_to_array(btrim(after), ' ');
      if btrim(after) = '' and ci < array_length(clauses, 1) then
        nxt := regexp_split_to_array(btrim(regexp_replace(clauses[ci + 1], '\s+', ' ', 'g')), ' ');
      end if;
      if nxt is not null and array_length(nxt, 1) between 1 and 2 and nxt[1] ~ '^[A-Z][A-Za-z]{2,}$' and nxt[1] !~* '(ing|ment|ments|ies|ers)$'
         and not (lower(nxt[1]) = any (stop_w)) and not (lower(nxt[1]) = any (gen_w))
         and (array_length(nxt, 1) = 1 or nxt[2] ~ '^[A-Z][a-z]+$' and not (lower(nxt[2]) = any (stop_w))) then
        core_words := nxt;
      end if;
    end if;
    continue when coalesce(array_length(core_words, 1), 0) = 0;
    continue when not exists (select 1 from unnest(core_words) x where etl.site_kind_at(lower(x)) is null);
    -- an institution whose name is only common words ("Bari Jame Mosque", "Pablic Graveyard", "Durga
    -- Mondir", "Uttar Para Jame Mosque") is read as weak: step 36 places it only when no other
    -- feature of its upazila shares its core; a title that names it besides another one is not
    -- whole (an empty name - "Hospital Building at …", "Cow Hat Shade" - is a part of a building,
    -- not another site)
    is_weak := not exists (select 1 from unnest(core_words) x
                            where not (lower(x) = any (weak_w)
                                       or (x ~* '[a-z]' and length(public.dm_skel(x)) >= 2 and public.dm_skel(x) = any (weak_k))));
    key := ty || ':' || public.dm_norm(array_to_string(core_words, ' '));
    continue when key = any (seen) or public.dm_norm(array_to_string(core_words, ' ')) = '';
    seen := seen || key;
    n := n + 1;
    seq := n;
    inst_name := btrim(array_to_string(name_words, ' ') || ' ' || occ_w[j]);
    inst_type := ty;
    core := array_to_string(core_words, ' ');
    core_norm := public.dm_norm(core);
    village := vill; union_name := un; ward := wd;
    o_name := o_name || inst_name; o_type := o_type || inst_type; o_core := o_core || core; o_norm := o_norm || core_norm;
    o_weak := o_weak || is_weak;
    end loop;
  end loop;
  -- a list of items ("1. … 2. …", "Part-A … Part B", "(a) … (b)"): whole only when every item
  -- names one of the institutions read (docs/LOCATE.md: multi-site titles resolve all or nothing)
  -- not whole either: a landmark or an unread institution beside the ones read, or another site
  -- that is an office or a building of no kind read here (independent check of L2, 12 Dec 2026)
  unread := (true = any (o_weak)) and (false = any (o_weak));
  all_items := not shared_kind and not landmark_seen and not unread and not other_site;
  -- (decimal numbers - coordinates, lengths - are taken out first: "Latitude: 25.10388" is no item 25;
  -- numbers glued to a word mark items only when there are two or more: "… Rashid House2 Water
  -- Passing Drain … Pond4 Guide Wall …", P-295056, not "PEDP4 Muradnagar")
  -- (list marks without brackets, "a Construction of … .b Construction of … .cConstruction", are given
  -- brackets when there are an "a" and a "b": P-120017, P-1081849)
  tt := t;
  if t ~ '^\s*a\s*[A-Z][a-z]' and t ~ '[.;]\s*b\s*[A-Z][a-z]' then
    tt := regexp_replace(t, '(^|[.;])\s*([a-h])\s*(?=[A-Z][a-z])', '\1 (\2) ', 'g');
  end if;
  items := array(select x from regexp_split_to_table(regexp_replace(tt, '[0-9]+\s*\.\s*[0-9]+', ' ', 'g'),
                                                     '(?:^|\s|(?<=[.;,]))(?:\(?\d{1,2}\s*[.)](?![0-9])|part[\s-]*[a-z0-9]{1,2}\s*[:.)-]|\(?[a-h]\)|\(?[ivx]{1,4}\))\s*'
                                                     || case when (select count(*) from regexp_matches(t, '[a-z]{2}[0-9]{1,2}\s+[A-Z]', 'g')) >= 2
                                                             then '|(?<=[a-z]{2})[0-9]{1,2}\s+(?=[A-Z])' else '' end, 'i') x
                  where length(btrim(x)) >= 8);
  -- every item names one of the institutions read: its name and a kind word ("(a) Gate at Damgara
  -- Road … (b) Toilet on Damgara Central Jame Mosque" is two sites, P-516004)
  if coalesce(array_length(items, 1), 0) >= 2 and all_items then
    foreach it in array items loop
      if not exists (select 1 from unnest(o_norm) c where ' ' || public.dm_norm(it) || ' ' like '% ' || c || ' %')
         or it !~* ('\m(school|gps|rngps|college|madras\w*|madrsa|mosque|masque|masjid|mosjid|moszid|mojid|eid\w*|idgah|grave\w*|goro?sthan|(?:gono\s*)?kob[oa]r\w*|kabar\w*|mandir|mondir|temple|church|pagoda|kyang|bazar|bazaar|hat|haat|market|ghat|hospital|clinic|complex|uhc|uzhc|fwc|parishad|academy|bidyal\w*|biddyal\w*|shel+ters?|sel+ters?|shal+ters?|kendr[oa])\M|'
                   || 'বিদ্যালয়|কলেজ|মাদ্রাসা|মাদরাসা|মসজিদ|মন্দির|বাজার|হাট|ঘাট|হাসপাতাল|পরিষদ|ক্লিনিক|কবরস্থান|গোরস্থান|ঈদগাহ|কেন্দ্র|শেল্টার|সেল্টার') then
        all_items := false;
      end if;
    end loop;
  end if;
  for i in 1 .. coalesce(array_length(o_name, 1), 0) loop
    seq := i; inst_name := o_name[i]; inst_type := o_type[i]; core := o_core[i]; core_norm := o_norm[i];
    village := vill; union_name := un; ward := wd; weak := o_weak[i];
    return next;
  end loop;
end $$;

-- The core of a gazetteer name, comparable with etl.site_phrase's core_norm: the name before its
-- first comma, without brackets, a leading number ("22-No Kaichkuri", "৫২নং"), its kind phrase at
-- the end (when has_kind: the LGED survey's Latin names carry none, "SAHEBER HAT" is a school) and
-- the generic words; public.dm_norm of what is left (empty: a generic name).
create or replace function etl.inst_core(name text, has_kind bool default true) returns text
language plpgsql immutable parallel safe as $$
declare n text; w text; out_words text[] := '{}'; m text;
begin
  if name is null then return null; end if;
  n := etl.bn_fold(split_part(name, ',', 1));
  n := regexp_replace(n, '\([^)]*\)|\[[^]]*\]', ' ', 'g');
  n := regexp_replace(n, '^\s*[0-9০-৯]+\s*(?:-?\s*(?:no\.?|নং|নম্বর)\s*)?', '', 'i');
  n := regexp_replace(n, '\.(?=[A-Za-z]{2})', '. ', 'g');
  if has_kind then
    -- a shelter's words at the end first ("Rampur GPS cum Cyclone Shelter", "Rampur Cyclone Shelter"),
    -- then the school's when the shelter stands in one (card K2b); "Rampur Bazar Cyclone Shelter"
    -- keeps "Rampur Bazar", the name a title gives it
    m := regexp_replace(n, '\s*(?:[-–]|\mcum\M|\mkam\M|&|\mand\M|ও)?\s*(?:' || etl.site_shelter_re(false) || '|' || etl.site_shelter_re(true)
                           || ')\s*[-.\s0-9]*$', '', 'i');
    if m is distinct from n then
      n := m;
      if etl.site_kind_of((regexp_match(n, '(' || etl.bn_fold(etl.site_kind_re()) || ')\s*[.\s]*$', 'i'))[1]) ~ '(school|college|madrasa)' then
        n := regexp_replace(n, '\s*(' || etl.bn_fold(etl.site_kind_re()) || ')\s*[.\s]*$', '', 'i');
      end if;
    else
      n := regexp_replace(n, '\s*(' || etl.bn_fold(etl.site_kind_re()) || ')\s*[.\s]*$', '', 'i');
    end if;
  end if;
  foreach w in array regexp_split_to_array(btrim(n), '\s+') loop
    w := regexp_replace(regexp_replace(w, '[.\-]+$', ''), '^[.\-]+', '');
    continue when w = '' or lower(w) = any (array(select etl.bn_fold(x) from unnest(etl.site_generic_words()) x)) or lower(w) ~ '^(jam-?e-?|jame-?e|e-)$';
    out_words := out_words || w;
  end loop;
  return public.dm_norm(array_to_string(out_words, ' '));
end $$;

-- Method 3: how the kind a title names fits a gazetteer feature's kind (docs/LOCATE.md "Scores"):
-- 'exact', 'compatible' (a school of unknown level and a high school, a school-and-college and a
-- college, a mosque and a place of worship of no stated religion, a union parishad and a town
-- hall …), or null: not a candidate at all. A high school never matches a primary school, a mosque
-- never an eidgah, an upazila health complex never a community clinic (those pairs are simply not
-- listed).
create or replace function etl.site_type_match(phrase_type text, feature_kind text) returns text
language sql immutable parallel safe as $$
  select case
    when phrase_type is null or feature_kind is null then null
    when phrase_type = feature_kind then 'exact'
    when (phrase_type, feature_kind) in (
      ('school', 'school_primary'), ('school', 'school_secondary'), ('school', 'school_college'),
      ('school_primary', 'school'), ('school_secondary', 'school'), ('school_college', 'school'),
      ('school_secondary', 'school_college'), ('school_college', 'school_secondary'),
      ('college', 'school_college'), ('school_college', 'college'),
      ('medical_college', 'hospital'), ('hospital', 'medical_college'),
      ('uhc', 'hospital'), ('hospital', 'uhc'),
      ('community_clinic', 'clinic'), ('fwc', 'clinic'),
      ('mosque', 'place_of_worship'), ('temple', 'place_of_worship'), ('church', 'place_of_worship'),
      ('pagoda', 'place_of_worship'),
      ('market', 'growth_centre'), ('growth_centre', 'market'),
      ('up_office', 'townhall'), ('up_office', 'govt_office'), ('upazila_complex', 'govt_office'),
      ('upazila_complex', 'townhall')) then 'compatible'
  end $$;

-- Method 3's two-list rule (owner, 23 Dec 2026): a pin only when two independent lists put a
-- fitting institution within 150 m. The list a gazetteer point belongs to, or null when the point
-- is no witness at all: LGED's school survey is a name aid only (its points never place anything),
-- so are OpenStreetMap points whose source tag says they were copied from LGED; an OpenStreetMap
-- point copied from the Survey of Bangladesh counts as NSDI, not as a second list; DeshMap's own
-- typed pins and the name-only lists (BANBEIS, DGHS registry) are no list. DGHS's facility
-- coordinates (W4, source dghs_loc, card K2d) are a third list.
create or replace function etl.m3_point_list(source_id text, ext_ids jsonb) returns text
language sql immutable parallel safe as $$
  select case
    when source_id = 'osm' and coalesce(ext_ids ->> 'source', '') || ' ' || coalesce(ext_ids ->> 'source_name', '') ~* '\mlged\M' then null
    when source_id = 'osm' and coalesce(ext_ids ->> 'source', '') || ' ' || coalesce(ext_ids ->> 'source_name', '') ~* 'nsdi|survey\s+of\s+bangladesh|\msob\M' then 'nsdi'
    when source_id = 'osm' then 'osm'
    when source_id = 'nsdi' then 'nsdi'
    when source_id = 'dghs_loc' then 'dghs_loc'
  end $$;

-- Step 51's "the title names this place" hints draw from one list: a source may give a hint only if
-- one list alone is trusted enough to name a place. DGHS's facility coordinates (dghs_loc) are not:
-- 9% of them lie more than 5 km from a same-name OpenStreetMap / NSDI point (card K2d), so they count
-- only as half of a two-list pair (coordinator ruling, 24 Dec 2026). The DGHS registry's names
-- (source dghs) still name the facility.
create or replace function etl.hint_source_ok(source_id text) returns boolean
language sql immutable parallel safe as $$
  select source_id is distinct from 'dghs_loc'
$$;

-- "About here" markers (docs/specs/about-here/SPEC.md section 5, rule 2; card AH1): the lists whose
-- own point may carry a marker for a work two readers agreed on. `lists` is the gate's statement
-- (app.loc_gate 'agent_site_about' threshold -> 'lists', migration 312), so leaving DGHS out (SPEC
-- decision D1) is a migration, not a code change. Only NSDI, OpenStreetMap and DGHS's located
-- facilities can ever qualify: another work's typed pin (deshmap_pin) is never a site, and LGED's
-- school survey (lged_edu) is a name aid only (owner 23 Dec 2026), whatever `lists` says. An
-- OpenStreetMap point whose source or source_name tag mentions LGED at all is LGED's survey copied
-- (as step 37 reads it: any 'lged', fail closed). Unlike etl.m3_point_list, an OpenStreetMap point
-- copied from the Survey of Bangladesh stays an OpenStreetMap point here: it is shown under its own
-- licence and list name, and one list is all a marker claims. A missing or malformed `lists` allows
-- nothing.
create or replace function etl.about_list_ok(source_id text, ext_ids jsonb, lists jsonb) returns boolean
language sql immutable parallel safe as $$
  select coalesce(
           source_id in ('nsdi', 'osm', 'dghs_loc')
           and jsonb_typeof(lists) = 'array' and lists ? source_id
           and not (source_id = 'osm'
                    and coalesce(ext_ids ->> 'source', '') || ' ' || coalesce(ext_ids ->> 'source_name', '') ~* 'lged'),
         false)
$$;

-- "About here" rule 4: a point within about 30 m (0.0003 degrees, the test of step 30's
-- point_on_place_centre) of the centre of a union, pourashava, upazila, city corporation or district
-- is a centroid typed as a site, never a marker. `centres` is a table with the centre points in
-- column `c` (step 30's bld.place_centre in the build; a mock in test_rules.sql), so the rule can be
-- tested without a build. plpgsql, so loading the rules does not need bld to exist. A missing point
-- counts as on a centre (fail closed).
create or replace function etl.near_place_centre(pt geometry, centres regclass) returns boolean
language plpgsql stable as $$
declare
  hit boolean;
begin
  if pt is null then
    return true;
  end if;
  execute format('select exists (select 1 from %s c where st_dwithin($1, c.c, 0.0003))', centres) into hit using pt;
  return hit;
end $$;

-- "About here": the readers' agreed sites whose work is agreed whole. The same rows as
-- etl.loc_site_placements (loc_agent_rules.sql; about.int.test.ts holds them equal), read in one
-- pass instead of once per item: over the 17,439 accepted items of 25 Dec 2026 that function takes
-- 43 s, and step 65 runs at every build. loc_agent_rules.sql itself stays as it is (the hashes).
create or replace function etl.about_placements(p_candidates regclass)
returns table (record_id text, part integer, n_parts integer, input_hash text, feature_id text, labels integer)
language plpgsql stable rows 20000 as $$
begin
  -- (plpgsql: loc_agent_rules.sql, with etl.loc_decisions, is loaded after this file. Windows, not a
  -- join: the planner takes a function for 1,000 rows and would loop over them for each item. For the
  -- same reason this one says how many it returns.)
  return query
  select d.record_id, d.part, d.n_parts, d.input_hash, d.feature_id, d.labels
    from (select x.*, count(*) over (partition by x.record_id) as n,
                 -- the number of different features of the record
                 dense_rank() over (partition by x.record_id order by x.feature_id)
                   + dense_rank() over (partition by x.record_id order by x.feature_id desc) - 1 as n_features
            from etl.loc_decisions(p_candidates) x where x.task = 'site' and x.status = 'accepted') d
   where d.n = d.n_parts and d.n_features = d.n_parts;
end $$;

-- "About here" rule 11 (card AH2c): the key of a word of a name (public.dm_norm, as etl.inst_core writes it),
-- the same for two spellings of one word. Its consonant skeleton (public.dm_skel, or public.dm_bn_skel for a
-- Bangla word) without h, so "Habib" is "Hobib", "Rahaman" is "Rahman" and "Ubhal" is "Ubahal"; the four
-- directions and "middle" by meaning, in either language and their usual spellings ("Dakkhin" is "Dakshin");
-- a run of initials (etl.about_initials: "=bmd") and a word with no skeleton by themselves. Skeletons
-- collide easily: they are only compared between the names of one item. (The directions are written as
-- public.dm_norm writes uttar / uttor, dakshin / dakkhin / dokkhin / dhokkin, pashchim / poschim, moddho /
-- moddha / maddha / madhya / madhyo / moddhya, middle, দক্ষিণ, পূর্ব: test_rules.sql holds each spelling to its
-- key. Spelt out, not normalised at each call: this runs for every word of every name of every marker.)
create or replace function etl.about_word_key(w text) returns text
language sql immutable parallel safe as $$
  select case
    when w in ('utar', 'utor', 'north', 'উত্তর') then '#n'
    when w in ('daksin', 'dakhin', 'dokhin', 'dhokin', 'south', 'দক্ষিন') then '#s'
    when w in ('purba', 'purbo', 'east', 'পুর্ব') then '#e'
    when w in ('paschim', 'poschim', 'west', 'পশ্চিম') then '#w'
    when w in ('modho', 'modha', 'madha', 'madhia', 'madhio', 'modhia', 'midle', 'মধ্য') then '#m'
    when w like '=%' then w
    else coalesce(nullif(replace(case when w ~ '[a-z]' then public.dm_skel(w) else public.dm_bn_skel(w) end, 'h', ''), ''), w) end $$;

-- "About here" rule 11: a name's words with each run of single Latin letters made one word, marked "=": "B. M. D."
-- and "M.U." are "=bmd" and "=mu" (etl.about_word_key keeps them as they are).
create or replace function etl.about_initials(w text[]) returns text[]
language plpgsql immutable parallel safe as $$
declare
  o text[] := '{}';
  run text := '';
  x text;
begin
  foreach x in array coalesce(w, '{}') loop
    if x ~ '^[a-z]$' then
      run := run || x;
    else
      if run <> '' then o := o || ('=' || run); run := ''; end if;
      o := o || x;
    end if;
  end loop;
  if run <> '' then o := o || ('=' || run); end if;
  return o;
end $$;

-- "About here" rule 11: a name's word nw (key nk, etl.about_word_key) stands for the phrase's word qw (key qk).
-- The same key; or one consonant more or less in a key of three or more ("Kolmapur" and "Kolapur"), but not
-- one consonant for another, which often makes another place ("Dhalipur" is not "Dhanipur"). A run of
-- initials (etl.about_initials) stands for the word of its letters, or of its letters' skeleton ("=bmd" for
-- "BMD", "=bb" for "Bibi"); two runs for each other when one begins the other or they are one without c, n
-- and s (etl.inst_core leaves out a lone c, n or s, which "&" and "and" leave behind: "K.C" and "K").
create or replace function etl.about_keys_close(nw text, nk text, qw text, qk text) returns boolean
language plpgsql immutable parallel safe as $$
declare
  l text;
  sh text;
begin
  if nk = qk then return true; end if;
  if qw like '=%' and nw like '=%' then
    return qw like nw || '%' or nw like qw || '%' or translate(qw, 'cns', '') = translate(nw, 'cns', '');
  end if;
  if qw like '=%' then return coalesce(substr(qw, 2) in (nw, nk), false); end if;
  if nw like '=%' then return coalesce(substr(nw, 2) in (qw, qk), false); end if;
  if nk like '#%' or qk like '#%' or abs(length(nk) - length(qk)) <> 1 or least(length(nk), length(qk)) < 3 then
    return false;
  end if;
  if length(nk) > length(qk) then l := nk; sh := qk; else l := qk; sh := nk; end if;
  for i in 1 .. length(l) loop
    if overlay(l placing '' from i for 1) = sh then return true; end if;
  end loop;
  return false;
end $$;

-- "About here" rule 11: how a name's words n fit the words q of the phrase the readers were asked about (both
-- as public.dm_norm writes them): {the words of q that n lacks, the words of n that q lacks}. A word is in
-- the other when a word there stands for it (etl.about_keys_close); or two words written as one or one as
-- two, with the same key ("Tilakchor" and "Tilak Char", "Bakulhat" and "Bakul Hat"; never a run of
-- initials); or a word of n begins with a word of q of four letters or more ("Rimpa" in "RimpaGrils"). Never
-- lacking on either side: a title before a person's name (Dr., Md., Mohd., Mst., Alhaj, Haji, Begum) and,
-- as status words are not (rule J), a kind word the phrase keeps at its start ("Madrasa … Madrasa"); nor, in
-- n, a kind, level or status word etl.inst_core kept because it is misspelt ("Grils", "Dakil": the keys of
-- girls, dakhil, school, college, madrasa, masjid, mosque, model, pilot, govt, government, secondary,
-- primary, degree, junior, senior, registered, kamil, fazil, academy), or kept as it is ("Woman", "Mohila",
-- "Dak." for Dakhil). An empty name lacks every word of q.
create or replace function etl.about_words_fit(q text[], n text[]) returns integer[]
language plpgsql immutable parallel safe as $$
declare
  nw text[] := etl.about_initials(n);
  qw text[] := etl.about_initials(q);
  nn int := coalesce(cardinality(etl.about_initials(n)), 0);
  nq int := coalesce(cardinality(etl.about_initials(q)), 0);
  nk text[] := '{}';
  nj text[] := '{}';  -- nj[j]: the key of words j and j + 1 written as one
  qk text[] := '{}';
  qj text[] := '{}';
  qhit boolean[] := array_fill(false, array[nq]);
  nhit boolean[] := array_fill(false, array[nn]);
  missing int := 0;
  extra int := 0;
begin
  -- (plpgsql and each key once: as one query over the pairs of words it took 70 ms an item)
  for j in 1 .. nn loop
    nk[j] := etl.about_word_key(nw[j]);
    if j < nn and nw[j] !~ '^=' and nw[j + 1] !~ '^=' then nj[j] := etl.about_word_key(nw[j] || nw[j + 1]); end if;
  end loop;
  for i in 1 .. nq loop
    qk[i] := etl.about_word_key(qw[i]);
    if i < nq and qw[i] !~ '^=' and qw[i + 1] !~ '^=' then qj[i] := etl.about_word_key(qw[i] || qw[i + 1]); end if;
  end loop;
  for i in 1 .. nq loop
    for j in 1 .. nn loop
      if etl.about_keys_close(nw[j], nk[j], qw[i], qk[i])
         or qk[i] = nj[j] or (j > 1 and qk[i] = nj[j - 1])
         or nk[j] = qj[i] or (i > 1 and nk[j] = qj[i - 1])
         or (length(qw[i]) >= 4 and qw[i] !~ '^=' and nw[j] like qw[i] || '%') then
        qhit[i] := true;
        nhit[j] := true;
      end if;
    end loop;
  end loop;
  for i in 1 .. nq loop
    if not qhit[i] and qw[i] not in ('dr', 'md', 'mohd', 'mst', 'alhaj', 'haji', 'begum')
       and qw[i] !~ '^(madras[a-z]*|madrsa|schul|school|colege|bidyal[a-z]*|masjid|mosque)$' then
      missing := missing + 1;
    end if;
  end loop;
  for j in 1 .. nn loop
    if not nhit[j] and nw[j] not in ('dr', 'md', 'mohd', 'mst', 'alhaj', 'haji', 'begum', 'woman', 'women', 'womens', 'mohila', 'mahila', 'dak')
       and nk[j] not in ('grls', 'grl', 'dkl', 'scl', 'klg', 'mdrs', 'msjd', 'msk', 'mdl', 'plt', 'gbt', 'gbrnmnt', 'skndr',
                         'prmr', 'dgr', 'jnr', 'snr', 'rgd', 'rgstrd', 'kml', 'fjl', 'kdm') then
      extra := extra + 1;
    end if;
  end loop;
  return array[missing, extra];
end $$;

-- "About here" rule 11 (card AH2c, after read 1 of 25 Dec 2026): a look-alike of a name-only list (BANBEIS,
-- the DGHS registry; the item's `alikes`, no position) fits the phrase the readers were asked about better
-- than every name of the picked institution, in one of two ways (etl.about_words_fit):
--   (a) it has more of the phrase's words: "Kolapara Dr. Habib High School" is asked about, the list's point is
--       "Dr. Habib High School", and BANBEIS knows a "Kolapara Dr. Hobib High School"; "Dhalipur Rahmania Alim
--       Madrasa", the point "Dhanipur Rahmania …", BANBEIS "Dhalipur Rahmania …";
--   (b) both have all of them, and the look-alike has fewer words the phrase lacks: "Kolapara High School" is
--       asked about, the point is "Rimpa Kolapara High School", BANBEIS knows a "Kolapara High School" (the
--       coordinator's ruling of 25 Dec 2026, after read 1: also when the extra word is a place the texts name
--       elsewhere, which one reader of read 1 took for the place and the other did not).
-- (Made-up names, the shapes of read 1's wrong items.) The readers' sheet says no or unsure to all three
-- (rules D, E and H): the marker would claim the one institution where the texts may mean the other. The
-- words are etl.inst_core's (kind, level and status words - Govt., Registered, Model, Pilot, High, Degree - do
-- not count: rules D and J) and the phrase's own core; a look-alike of the picked institution's own name fits
-- no better and is ignored. Only the payload is read; nothing in it changes. A pick missing from the item's
-- candidates is refused (fail closed); an item with no look-alike is never refused. A phrase of generic words
-- only (an empty core) has no word to lack, so (a) never refuses it, but (b) does when a look-alike has fewer
-- words than every name of the picked institution ("Rimpa Dr. Habib High School" picked, BANBEIS "Dr. Habib
-- High School").
create or replace function etl.about_alike_fits_better(payload jsonb, pick text) returns boolean
language sql immutable parallel safe as $$
  select case when coalesce(jsonb_array_length(payload -> 'alikes'), 0) = 0 then false else coalesce((
    with q as (select string_to_array(public.dm_norm(coalesce(payload -> 'phrase' ->> 'core', '')), ' ') as w),
    p as materialized (
      select etl.about_words_fit(q.w, string_to_array(etl.inst_core(n), ' ')) as f
        from q, jsonb_array_elements(payload -> 'candidates') c, jsonb_array_elements_text(c -> 'names') n
       where c ->> 'feature_id' = pick),
    a as materialized (
      select etl.about_words_fit(q.w, string_to_array(x.core, ' ')) as f
        from q, (select etl.inst_core(y ->> 'name') as core from jsonb_array_elements(payload -> 'alikes') y) x
       where x.core <> '')
    select not exists (select 1 from p)
           or exists (select 1 from a
                       where not exists (select 1 from p
                                          where not (a.f[1] < p.f[1] or (a.f[1] = 0 and p.f[1] = 0 and a.f[2] < p.f[2]))))
      from q), true) end $$;

-- "About here" rule 12 (card AH2c): the names among `names` (each as public.dm_norm writes it) that the text t
-- has as whole words, by public.dm_norm, each once and in order.
create or replace function etl.about_names_found(t text, names text[]) returns text[]
language plpgsql immutable parallel safe as $$
declare
  x text := ' ' || public.dm_norm(coalesce(t, '')) || ' ';
  found text[] := '{}';
  n text;
begin
  -- (plpgsql: as one SQL query over unnest(names) it took about 2 ms a call, 34 s over 15,359 markers)
  foreach n in array coalesce(names, '{}') loop
    if x like '% ' || n || ' %' and not n = any (found) then found := found || n; end if;
  end loop;
  return (select coalesce(array_agg(y order by y), '{}') from unnest(found) y);
end $$;

-- "About here" rule 12 (card AH2c, the coordinator's ruling of 25 Dec 2026 after read 1): the location words
-- name a district and not the marker's own. `found` are the district names they have (etl.about_names_found),
-- `districts` maps each name to its district, `own_names` are the names of the work's own unions and
-- upazilas: a district name that is one of those is not counted (a "Rampur" upazila in a district other than
-- Rampur's is the commonest false hit: without that, 44 of the 15,359 would-be markers of 25 Dec 2026 were
-- refused, with it 17). A blunt rule: it refuses about 17 markers, many of them probably right, because the
-- texts cannot tell an upazila or a division named like a district from the district, nor a district's
-- name inside an institution's or a union's name from the district. It refuses read 1's one wrong item
-- whose location words named another upazila and district than its places, and none of its right ones.
-- A marker with no district (no place) is refused when a district is named (fail closed).
create or replace function etl.about_district_elsewhere(found text[], districts jsonb, district_id text, own_names text[])
returns boolean
language sql immutable parallel safe as $$
  select exists (select 1 from unnest(found) n where n <> all (coalesce(own_names, '{}')))
     and not exists (select 1 from unnest(found) n where districts ->> n = district_id)
$$;

-- "About here" (docs/specs/about-here/SPEC.md section 5; card AH2): the markers that rules 1-12 allow,
-- one row per work and part, whatever the gate says (step 65, 65_about_here.sql, keeps them as
-- bld.about_would and publishes them only while agent_site_about is on). Runs after step 60: rule 8
-- needs every method's pins and lines, rule 9 the work's kind.
--
-- The CTE `ok` repeats the conditions of step 37's `ok` (37_loc_agent.sql), which stays untouched;
-- about.int.test.ts "same rule as step 37" fails when one of the two moves alone. What a marker asks
-- beyond step 37:
--   rule 2   the point's list is one the gate names (etl.about_list_ok): no typed pin of another work;
--   rule 3   no admin_conflict (a DGHS point outside the upazila DGHS itself writes has the column, not
--            a flag);
--   sec. 5   the list gives a point: where it gives only an outline (an OpenStreetMap building), the
--            gazetteer's pt is worked out, and a marker sits at the list's own point or nowhere;
--   rule 4   not on a place centre (etl.near_place_centre);
--   rule 6   also inside the outline of the finest union, pourashava or upazila the *work* ended up with
--            (step 40 moves some, and another record may name a finer place), with no allowance: the page
--            says "somewhere in this union" and shades it (the lead's ruling of 25 Dec 2026, before any read
--            was drawn). Step 37's 2 km stay in `ok`, for the record's own place: they say which institution
--            was meant, not where a marker may stand;
--   rule 7   counted over every agreed pick on a current hash, also one another rule refuses (the
--            lead's ruling of 25 Dec 2026): stricter than step 37's shared_point, which counts what it would draw;
--   rules 8, 9, 10   on the work: no pin or line, no purchase, its records do not contradict each other;
--   rule 11  no look-alike of a name-only list fits the words the readers were asked about better than the
--            picked institution's names: more of them, or all of them with fewer words besides
--            (etl.about_alike_fits_better; card AH2c, after read 1 failed). Like rule 6 it refuses in
--            `good`, so rule 7 still counts the pick, and with rule 10 a work loses all its markers when one
--            of its institutions is refused;
--   rule 12  the item's location words name no district (a name, as pub_next.place_alias has it, of one
--            district only and of four letters or more) unless the marker's own district is named too;
--            a name that is also one of the work's own unions or upazilas does not count
--            (etl.about_district_elsewhere). Refused in `good` too. A blunt rule: see the function.
-- Rule 10 over several records of a work fails closed: when two of them have different accepted
-- picks for one part (even a pick another rule refuses), or name different numbers of institutions, the
-- work gets none; when they agree, the lowest record id stands for them.
create or replace function etl.about_rows(p_candidates regclass)
returns table (work_id bigint, part smallint, n_parts smallint, record_id text, feature_id text, list text, licence text,
               geom geometry(Point, 4326), place_id text, union_id text, upazila_id text, district_id text, how jsonb)
language plpgsql stable as $$
declare
  v_lists jsonb;
begin
  if to_regclass('gz.feature') is null then
    raise notice 'about here: gz is not loaded; no rows';
    return;
  end if;
  -- an empty table would let every centroid through rule 4
  if not exists (select 1 from bld.place_centre pc where pc.c is not null) then
    raise exception 'about here: bld.place_centre is empty, so rule 4 (no marker on a place centre) cannot be judged';
  end if;
  -- and an empty list of district names would let every marker through rule 12 (card AH2d)
  if not exists (select 1 from pub_next.place_alias a where a.tier = 'district' and length(a.alias_norm) >= 4
                  group by a.alias_norm having count(distinct a.place_id) = 1) then
    raise exception 'about here: pub_next.place_alias has no district names, so rule 12 (no other district named) cannot be judged';
  end if;
  select g.threshold -> 'lists' into v_lists from app.loc_gate g where g.method = 'agent_site_about';

  return query execute format($q$
    with pl as materialized (select p.*, r.work_id from etl.about_placements(%1$L) p join pub_next.record r using (record_id)),
    -- every agreed pick, of works agreed whole or not, with its record's best place as in `best`, or
    -- the place of the record's pin or line when it has no other (no marker, rule 8, but it counts
    -- for rule 7). A lookup per pick: the planner takes loc_decisions for 1,000 rows and would loop.
    dec as materialized (
      select d.record_id, d.part, d.feature_id, r.work_id,
             (select rp.place_id from pub_next.record_place rp join bld.place_up up on up.place_id = rp.place_id
               where rp.record_id = d.record_id and rp.precision between 1 and 4
               order by rp.precision <= 2, rp.precision, rp.place_id limit 1) as best_place
        from etl.loc_decisions(%1$L) d join pub_next.record r using (record_id) where d.task = 'site' and d.status = 'accepted'
    ),
    -- the record's best place, as step 37 takes it
    best as (
      select distinct on (rp.record_id) rp.record_id, rp.place_id, up.union_id, up.upazila_id
        from pub_next.record_place rp join bld.place_up up on up.place_id = rp.place_id
       where rp.record_id in (select record_id from pl) and rp.precision between 3 and 4
       order by rp.record_id, rp.precision, rp.place_id
    ),
    ok as materialized (
      select p.*
        from pl p
        join best b using (record_id)
        join gz.feature f on f.feature_id = p.feature_id
        join %1$s c on c.record_id = p.record_id and c.task = 'site' and c.part = p.part and c.input_hash = p.input_hash
        left join pub_next.place u on u.place_id = b.union_id
       where f.site_ok and f.pt is not null and coalesce(cardinality(f.flags), 0) = 0 and not coalesce(f.admin_conflict, false)
         and geometrytype(f.geom) = 'POINT'
         and etl.about_list_ok(f.source_id, f.ext_ids, $1)
         and not etl.near_place_centre(f.pt, 'bld.place_centre')
         and not etl.loc_landmark_only(f.kind, concat_ws(' ', c.payload -> 'work' ->> 'title_en', c.payload -> 'work' ->> 'title_bn'))
         and not exists (select 1 from pub_next.record_place rp where rp.record_id = p.record_id and rp.precision <= 2)
         and case when b.union_id is not null
                  then f.union_id = b.union_id or (u.geom is not null and st_dwithin(f.pt::geography, u.geom::geography, 2000))
                  else f.upazila_id = b.upazila_id end
    ),
    -- the place of the work the point lies in (inside its outline: rule 6), else one it is near, which
    -- gets no marker and is kept for rule 7 only
    placed as materialized (
      select o.*, wp.place_id, wp.union_id, wp.upazila_id, wp.district_id, wp.inside
        from ok o
        join gz.feature f on f.feature_id = o.feature_id
        cross join lateral (
          select w.place_id, w.union_id, w.upazila_id, w.district_id, coalesce(st_intersects(outline.geom, f.pt), false) as inside
            from pub_next.work_place w
            left join pub_next.place outline on outline.place_id = w.place_id
            left join pub_next.place u on u.place_id = w.union_id
           where w.work_id = o.work_id
             and w.precision = (select min(x.precision) from pub_next.work_place x where x.work_id = o.work_id and x.precision between 3 and 4)
             and case when w.union_id is not null
                      then f.union_id = w.union_id or (u.geom is not null and st_dwithin(f.pt::geography, u.geom::geography, 2000))
                      else f.upazila_id = w.upazila_id end
           order by inside desc, w.seq
           limit 1) wp
    ),
    -- shared_point (rule 7): by the best places of all records that agreed on the feature, and by the
    -- works' places. A pick that rule 6 refuses for its own record counts too: it shows that the
    -- name is not unique. (Step 37 counts only the picks that pass its other conditions.)
    shared as (
      select feature_id from dec group by feature_id having count(distinct best_place) > 1
      union
      select feature_id from placed group by feature_id having count(distinct place_id) > 1
    ),
    -- works whose records contradict each other (rule 10)
    contradicted as (
      select work_id from dec group by work_id, part having count(distinct feature_id) > 1
      union
      select r.work_id from %1$s c join pub_next.record r using (record_id)
       where c.task = 'site' group by r.work_id having count(distinct c.n_parts) > 1
    ),
    -- rule 12: the districts' names (of one district only) and the names of each work's own unions and upazilas
    dname as materialized (
      select array_agg(name) as names, jsonb_object_agg(name, district_id) as districts
        from (select a.alias_norm as name, min(a.place_id) as district_id from pub_next.place_alias a
               where a.tier = 'district' and length(a.alias_norm) >= 4
               group by a.alias_norm having count(distinct a.place_id) = 1) d
    ),
    own as materialized (
      select wp.work_id, array_agg(distinct a.alias_norm) as names
        from pub_next.work_place wp join pub_next.place_alias a on a.place_id in (wp.union_id, wp.upazila_id)
       where wp.precision between 3 and 4 and wp.work_id in (select work_id from placed)
       group by wp.work_id
    ),
    good as (
      select p.*, count(*) over (partition by p.record_id) as n_good
        from placed p join pub_next.work w on w.work_id = p.work_id
        join %1$s c on c.record_id = p.record_id and c.task = 'site' and c.part = p.part
        cross join dname
        left join own on own.work_id = p.work_id
       where p.inside and w.site_kind is distinct from 'purchase'
         and not exists (select 1 from pub_next.work_place x where x.work_id = p.work_id and x.precision <= 2)
         and p.feature_id not in (select feature_id from shared)
         and p.work_id not in (select work_id from contradicted)
         and not etl.about_alike_fits_better(c.payload, p.feature_id)
         and not etl.about_district_elsewhere(
                   etl.about_names_found((select string_agg(x, ' ') from jsonb_array_elements_text(c.payload -> 'work' -> 'location_words') x),
                                         coalesce(dname.names, '{}')),
                   dname.districts, p.district_id, own.names)
    )
    select distinct on (g.work_id, g.part)
           g.work_id, g.part::smallint, g.n_parts::smallint, g.record_id, g.feature_id, f.source_id, s.licence, f.pt,
           g.place_id, g.union_id, g.upazila_id, g.district_id,
           -- (no id and no coordinate; union and upazila are where the point lies, by name)
           jsonb_build_object('method', 'agent_site_about', 'part', g.part, 'parts', g.n_parts, 'readers', g.labels,
                              'prompt_version', etl.loc_prompt_version(),
                              'feature', jsonb_build_object('name_en', f.name_en, 'name_bn', f.name_bn, 'kind', f.kind, 'village', f.village,
                                                            'union', un.name_en, 'union_bn', un.name_bn, 'upazila', uz.name_en, 'upazila_bn', uz.name_bn,
                                                            'source', f.source_id, 'source_title', s.title))
      from good g
      join gz.feature f on f.feature_id = g.feature_id
      join gz.source s on s.source_id = f.source_id
      left join pub_next.place un on un.place_id = f.union_id
      left join pub_next.place uz on uz.place_id = f.upazila_id
     where g.n_good = g.n_parts   -- all of its institutions, or none
     order by g.work_id, g.part, g.record_id
  $q$, p_candidates) using v_lists;
end $$;

-- Method 3: the words of an institution's name that tell two institutions of one place apart and that
-- etl.inst_core leaves out as generic: girls / boys, technical, model, pilot, zilla, academy,
-- moddho (middle), central, old, new, cadet … ("Phulpur Pilot Model Govt. High School" is not
-- "Phulpur Girls School", "Rangpur Technical School & College" not "Rangpur Academy", "Moddho
-- Kachubunia" not "Kochubunia"; independent check of L2, 12 Dec 2026). Two names match at 0.9 or
-- more only when their marks are the same (36_locate.sql caps the name score at 0.7 otherwise).
create or replace function etl.inst_marks(name text) returns text[] language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct m order by m), '{}')
    from (select case
                   when w in ('girl', 'girls', 'balika', 'mohila', 'mahila', 'women', 'womens', 'woman', 'ladies', 'বালিকা', 'মহিলা') then 'girls'
                   when w in ('boys', 'boy', 'balak', 'balok', 'বালক') then 'boys'
                   when w in ('technical', 'vocational', 'polytechnic', 'karigori', 'কারিগরি') then 'technical'
                   when w in ('model', 'মডেল') then 'model'
                   when w in ('pilot', 'পাইলট') then 'pilot'
                   when w in ('zilla', 'zila', 'jilla', 'জিলা') then 'zilla'
                   when w in ('academy', 'একাডেমি', 'একাডেমী') then 'academy'
                   when w in ('adarsha', 'adarsho', 'adorsho', 'adarsa', 'ideal', 'আদর্শ') then 'ideal'
                   when w in ('moddho', 'madda', 'moddhya', 'madhya', 'middle', 'মধ্য') then 'middle'
                   when w in ('central', 'kendrio', 'kendriya', 'kendriyo', 'কেন্দ্রীয়') then 'central'
                   when w in ('old', 'puraton', 'purano', 'পুরাতন', 'পুরানো') then 'old'
                   when w in ('new', 'notun', 'natun', 'নতুন') then 'new'
                   when w in ('cadet', 'ক্যাডেট') then 'cadet'
                   when w in ('cantonment', 'ক্যান্টনমেন্ট') then 'cantonment'
                   when w in ('laboratory', 'lab', 'ল্যাবরেটরি') then 'laboratory'
                   when w in ('residential', 'আবাসিক') then 'residential'
                   when w in ('railway', 'রেলওয়ে') then 'railway'
                   when w in ('police', 'পুলিশ') then 'police'
                 end as m
            from regexp_split_to_table(lower(etl.bn_fold(coalesce(name, ''))), '[^a-z\u0980-\u09ff]+') w) x
   where m is not null $$;

-- Method 3's decisions in 36_locate.sql, as functions so that test_rules.sql can try each one
-- (independent review of L2-fix, 17 Dec 2026).
-- A name whose distinguishing words (etl.inst_marks) differ from the feature's scores 0.7 at most:
-- a look-alike for uniqueness, never a match.
create or replace function etl.m3_name_cap(s_name numeric, q_marks text[], f_marks text[]) returns numeric
language sql immutable parallel safe as $$
  select case when q_marks is distinct from f_marks then least(s_name, 0.7) else s_name end $$;

-- The feature's village written in the title corroborates a match only when the village is not the
-- institution's own name (the LGED survey gives most schools their own name as village, so the title
-- writes it by construction). title_norm is ' ' || dm_norm(title) || ' '.
create or replace function etl.m3_village_corroborates(village text, f_core_norm text, title_norm text) returns bool
language sql immutable parallel safe as $$
  select village is not null and length(public.dm_norm(village)) >= 4
     and coalesce(title_norm, '') like '% ' || public.dm_norm(village) || ' %'
     and (f_core_norm is null
          or (' ' || f_core_norm || ' ' not like '% ' || public.dm_norm(village) || ' %'
              and ' ' || public.dm_norm(village) || ' ' not like '% ' || f_core_norm || ' %')) $$;

-- The tier of a query's best cluster (docs/LOCATE.md "Method 3 as built" e). unions_named: the
-- record's rows name a union. A weak name (etl.site_phrase: common words only) is placed only when no
-- other feature of the record's upazilas shares its core (weak_unique).
create or replace function etl.m3_tier(s_name numeric, type_exact bool, unions_named bool, in_union bool, in_upazila bool,
                                       blocked bool, admin_conflict bool, u int, n_sources int, village_in_title bool,
                                       weak bool, weak_unique bool) returns text
language sql immutable parallel safe as $$
  select case
    when u > 1 or (coalesce(weak, false) and not coalesce(weak_unique, false)) then 'not_unique'
    when s_name >= 0.9 and type_exact and ((unions_named and in_union) or (not unions_named and in_upazila))
         and not blocked and not admin_conflict then 'A'
    -- (always inside one of the record's upazilas: corroboration never takes a match outside the
    -- place the record already has, rule "only finer, only inside")
    when s_name >= 0.75 and not blocked and in_upazila
         and (((unions_named and in_union) or (not unions_named and in_upazila)) or n_sources >= 2 or village_in_title) then 'B'
    when s_name * case when type_exact then 1 else 0.8 end * case when in_union or in_upazila then 1 else 0.9 end >= 0.5 then 'C'
    else 'none' end $$;

-- Coordinates typed in the work's own records that a pin check refused: a match farther than 150 m
-- from them is dropped only when they lie outside the record's upazilas (a refused pair inside it is
-- logged, not acted on: about 43 strong matches were lost otherwise, independent review of L2-fix).
create or replace function etl.m3_refused_xy_drops(distance_m numeric, inside_record_upazila bool) returns bool
language sql immutable parallel safe as $$
  select coalesce(distance_m > 150, false) and not coalesce(inside_record_upazila, false) $$;

-- Method 7's site items (step 36 writes them, docs/LOCATE.md "Method 7"): the version of the rules
-- that build them (the phrase reader, the name and kind scores, which candidates are listed). It is
-- the payload's gz_snapshot and so part of every item's input_hash: bump it by hand when those rules
-- change, so the readers are asked again. Never a load date (a gazetteer reload re-asks only the
-- items whose shown facts changed).
create or replace function etl.m3_item_version() returns text language sql immutable as $$ select 'm3c-1' $$;

-- The order the readers get the items of current works in (pub.loc_candidate.priority, lower
-- first): open tenders, then closed ones awaiting a contract, then works under way; `n` is the
-- work's rank by value within its stage (1 = the largest). Null: not a current work, no item.
create or replace function etl.loc_priority(stage text, n bigint) returns integer
language sql immutable parallel safe as $$
  select case stage when 'tender_open' then 0 when 'tender_closed' then 1 when 'under_way' then 2 end * 1000000
         + least(greatest(n, 1), 999999)::int $$;

-- ------------------------------------------------------------------------------------------
-- Method 10, government compounds (docs/LOCATE.md "Method 10 — compounds"). The gazetteer's
-- compounds (gz.compound, etl/gz/build_compound.sql) are read with the first three; step 37
-- (37_compound.sql) reads the titles with the rest.

-- The compound kind a gazetteer feature's name makes it, or null. Per district: dc_office,
-- judge_court, jail, circuit_house, police_lines, district_hospital; per upazila: uhc,
-- upazila_parishad; by name: medical_college. A DC's residence, a magistrate's or an upazila's
-- court, a school or mosque named after the compound, an old or proposed one are not the compound.
create or replace function etl.compound_feature_kind(name text, feature_kind text) returns text
language sql immutable parallel safe as $$
  select case
    when feature_kind is null or feature_kind not in ('govt_office', 'courthouse', 'prison', 'hospital', 'police_station',
                                                      'uhc', 'upazila_complex', 'medical_college', 'townhall') then null
    when n ~ etl.bn_fold('(school|college|mosque|masjid|madras|club|market|bank|residence|bungalow|bunglow|বাসভবন|মসজিদ|বিদ্যালয়)')
         and not (n ~ etl.bn_fold('(medical college|মেডিকেল কলেজ)') and n !~ etl.bn_fold('(school|mosque|masjid|residence|বাসভবন|মসজিদ)')) then null
    when n ~ etl.bn_fold('(proposed|\mold\M|\mabandoned\M|প্রস্তাবিত|পুরাতন)') then null
    when n ~ etl.bn_fold('(circuit house|সার্কিট হাউ)') then 'circuit_house'
    when n ~ etl.bn_fold('(police lines?\M|পুলিশ লাইন)') and feature_kind in ('police_station', 'govt_office') then 'police_lines'
    when n ~ etl.bn_fold('(deputy commissioner|\md\.? ?c\.?''?s? office|collectorate|জেলা প্রশাসক|ডিসি অফিস|কালেক্টরেট)')
         and n !~ etl.bn_fold('(additional|taxes|\mtax\M|customs|police|\mland\M)') and feature_kind in ('govt_office', 'courthouse', 'townhall') then 'dc_office'
    when feature_kind = 'courthouse' and n ~ etl.bn_fold('(judge|sessions|জজ|দায়রা)') and n !~ etl.bn_fold('(magistrate|chowki|chauki|চৌকি|upazila)') then 'judge_court'
    when feature_kind = 'prison' and n ~ etl.bn_fold('(jail|prison|karagar|কারাগার|জেল)') then 'jail'
    when n ~ etl.bn_fold('(medical college|মেডিকেল কলেজ)') and feature_kind in ('hospital', 'medical_college') then 'medical_college'
    when feature_kind = 'uhc' or n ~ etl.bn_fold('(upazila|upozila|upazilla|উপজেলা) (health complex|স্বাস্থ্য কমপ্লেক্স)') then
         case when feature_kind in ('uhc', 'hospital') then 'uhc' end
    when feature_kind = 'hospital' and n ~ etl.bn_fold('((sadar|district|zilla|zila|general) hospital|জেলা সদর হাসপাতাল|সদর হাসপাতাল|জেনারেল হাসপাতাল)')
         and n !~ etl.bn_fold('(upazila|upozila|উপজেলা|private|clinic|maternity|\meye\M|chest|\mtb\M|leprosy|infectious|railway|police|dental|mother|ma o shishu|matri)') then 'district_hospital'
    when feature_kind = 'upazila_complex'
      or (feature_kind = 'govt_office' and n ~ etl.bn_fold('((upazila|upozila|upazilla) (parishad|complex)|উপজেলা পরিষদ)')) then 'upazila_parishad'
  end
  from (select lower(etl.bn_fold(coalesce(name, ''))) as n) x
$$;

-- The words a compound's name or a title's phrase may carry besides a place name, dm_norm'd.
create or replace function etl.compound_generic_words() returns text[]
language sql immutable parallel safe as $$
  select array_agg(distinct public.dm_norm(etl.bn_fold(w))) from unnest(array[
    'the', 'of', 'and', 'at', 'in', 'office', 'offices', 'govt', 'government', 'gov', 'bangladesh', 'building', 'bhaban',
    'bhabon', 'bhavan', 'main', 'complex', 'campus', 'compound', 'premises', 'area', 'district', 'dist', 'zila', 'zilla',
    'jela', 'jila', 'sadar', 'central', 'kendrio', 'kendriya', 'court', 'courts', 'judge', 'judges', 's', 'sessions',
    'session', 'judgeship', 'jail', 'prison', 'karagar', 'circuit', 'house', 'police', 'line', 'lines', 'hospital',
    'general', 'bed', 'beded', 'bedded', 'health', 'upazila', 'upozila', 'upazilla', 'parishad', 'deputy',
    'commissioner', 'commissioners', 'dc', 'collectorate', 'collector', 'medical', 'college', 'mch',
    'জেলা', 'সদর', 'কেন্দ্রীয়', 'কারাগার', 'জেল', 'সরকারি', 'অফিস', 'কার্যালয়', 'ভবন', 'আদালত', 'জজ', 'কোর্ট', 'দায়রা',
    'ও', 'এবং', 'সার্কিট', 'হাউজ', 'হাউস', 'পুলিশ', 'লাইন', 'লাইন্স', 'হাসপাতাল', 'জেনারেল', 'শয্যা', 'শয্যাবিশিষ্ট',
    'বেড', 'উপজেলা', 'স্বাস্থ্য', 'কমপ্লেক্স', 'পরিষদ', 'প্রশাসকের', 'প্রশাসক', 'ডিসি', 'কালেক্টরেট', 'মেডিকেল', 'কলেজ',
    'বাংলাদেশ']) w
$$;

-- The words of a compound's name (before its first comma, without brackets) that are neither
-- generic nor a number, dm_norm'd and in order. A feature fits its kind when nothing is left but
-- the names of the places it lies in (build_compound.sql); a medical college's are its name.
create or replace function etl.compound_rest(name text) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(w order by o), '{}')
    from unnest(regexp_split_to_array(public.dm_norm(etl.bn_fold(regexp_replace(split_part(coalesce(name, ''), ',', 1), '\([^)]*\)', ' ', 'g'))), ' '))
         with ordinality x(w, o)
   where w <> '' and w !~ '^[0-9]+$' and w <> all (etl.compound_generic_words())
$$;

-- The phrase that names a compound of each kind in a title (lower case, etl.bn_fold'ed).
create or replace function etl.compound_kind_re(kind text) returns text
language sql immutable parallel safe as $$
  select case kind
    when 'dc_office' then '(office of the deputy commissioner|deputy commissioner(''?s)? (office|compound|premises|campus|building|bhaban)|district commissioner(''?s)? office|\md\.? ?c\.?(''?s)? (office|compound|premises|bhaban|building)|collectorate|জেলা প্রশাসকের কার্যালয়|জেলা প্রশাসক কার্যালয়|ডিসি অফিস|কালেক্টরেট)'
    when 'judge_court' then '(district (and|&) sessions judge(''?s)?( court)?|district judge(''?s)? (court|office)|sessions judge(''?s)? court|judge(''?s)? court|judgeship|জেলা ও দায়রা জজ( আদালত)?|জজ আদালত|জজ কোর্ট|জজশীপ)'
    when 'jail' then '((district|central|zilla|zila) (jail|prison)|jela karagar|\mjail\M|\mprison\M|কারাগার|জেলখানা)'
    when 'circuit_house' then '(circuit house|সার্কিট হাউজ|সার্কিট হাউস)'
    when 'police_lines' then '(police lines?\M|পুলিশ লাইন্স|পুলিশ লাইন)'
    when 'district_hospital' then '((\d+[- ]?(bed|beded|bedded)\s+)?(district|zilla|zila|jela|sadar)\s+(sadar\s+)?hospital|(\d+[- ]?(bed|beded|bedded)\s+)?general hospital|জেলা সদর হাসপাতাল|সদর হাসপাতাল|জেনারেল হাসপাতাল)'
    when 'uhc' then '((upazila|upozila|upazilla|thana)\s+health\s+complex|\muhc\M|\muzhc\M|উপজেলা স্বাস্থ্য কমপ্লেক্স)'
    when 'upazila_parishad' then '((upazila|upozila|upazilla)\s+(parishad\s+(complex|campus|premises|compound|chattar|office|bhaban|bhabon|building|auditorium|hall)|complex)|উপজেলা পরিষদ (চত্বর|কমপ্লেক্স|ভবন|কার্যালয়|প্রাঙ্গণ|অডিটোরিয়াম|হলরুম))'
    when 'medical_college' then '(medical college(\s*(&|and)\s*hospital|\s+hospital)?|মেডিকেল কলেজ( ও)?( হাসপাতাল)?)'
  end
$$;

-- Why a phrase that names a compound does not place the work there, or null: a place next to it
-- ("near", "opposite", "from … to"), a street or another site named after it ("Circuit House
-- Road", "Jail Mosque", "Collectorate School"), a compound being built ("construction of a new
-- circuit house": it may stand elsewhere), a DC's or judge's residence (not in the office's
-- compound), another officer's office ("deputy commissioner of taxes").
create or replace function etl.compound_refusal(kind text, pre text, phrase text, post text) returns text
language sql immutable parallel safe as $$
  select case
    when pre ~ etl.bn_fold('\m(near|nearby|adjacent|adjoining|beside|besides|opposite|opp|front|behind|backside|from|to|towards|via|connecting|link|upto)\M[^,;:()]{0,25}$')
      or post ~ etl.bn_fold('^\S*\s*(পাশে|পার্শ্বে|সংলগ্ন|সামনে|নিকট|নিকটবর্তী|হতে|থেকে|পর্যন্ত|পিছনে)') then 'next_to'
    when post ~ etl.bn_fold('^\s*([a-z]+\s+)?(road|rd|street|lane|more|mor|moor)\M')
      or post ~ etl.bn_fold('^\s*(-\s*)?(feeder|bazar|market|ghat|bridge|culvert|mosque|masjid|jame|school|high school|college|para|sarak|link|crossing|intersection)\M')
      or post ~ etl.bn_fold('^\S*\s*(রোড|সড়ক|মোড়|মসজিদ|স্কুল|বিদ্যালয়|বাজার|ফিডার)')
      -- "Jail Khana Jame Mosque", "Judge Court Baytul Aman Jame Mosque": a place of worship named
      -- after the compound, which often stands outside it (the typed back-test)
      or post ~ etl.bn_fold('^\s*(-\s*)?([^\s,;:()]+\s+){0,3}(jame|mosque|masjid|mandir|temple|eidgah|madrasa|madrasha|মসজিদ|মন্দির|ঈদগাহ|মাদ্রাসা)')
      -- "Collectorate Public School", "Police Lines High School": a school named after the compound
      -- (a medical college's own words are its college)
      or (kind <> 'medical_college'
          and post ~ etl.bn_fold('^\s*(-\s*)?([^\s,;:()]+\s+){0,2}(school|college|madrasa|বিদ্যালয়|স্কুল|কলেজ)')) then 'named_after'
    when kind <> 'medical_college' and post ~ etl.bn_fold('^\s*(of\s+)?(taxes|tax|customs|excise|vat|rehabilitation)\M') then 'other_office'
    when pre ~ etl.bn_fold('\m(new|newly|proposed)\s+((district|zilla|zila|sadar|govt\.?|government|central|\d+[- ]?(bed|beded|bedded|storied|storey)[a-z]*)\s+)*$')
      or pre ~ etl.bn_fold('(নতুন|প্রস্তাবিত|নির্মিতব্য)\s*$')
      or pre ~ etl.bn_fold('\m(construction|establishment|establishing|setting up)\s+(of\s+)?(the\s+|a\s+)?((district|zilla|zila|sadar|govt\.?|government|central|\d+[- ]?(bed|beded|bedded|storied|storey)[a-z]*)\s+)*$')
      -- "for the proposed construction of the Shaheed Tajuddin Ahmad Medical College Hospital": its
      -- new site (the words between: its place or a medical college's name; not a building "at" it)
      or (pre ~ etl.bn_fold('\m(proposed|new)\s+(construction|establishment)\s+of\s+(the\s+)?([^\s,;:()]+\s+){0,4}$')
          and pre !~ etl.bn_fold('\m(proposed|new)\s+(construction|establishment)\s+of\M.*\m(at|in|inside|within|building|block|bhaban|ward|room)\M')) then 'being_built'
    when (kind in ('dc_office', 'judge_court')
          and (pre ~ etl.bn_fold('\m(residence|bungalow|bunglow)\s+(of\s+)?(the\s+)?$') or post ~ etl.bn_fold('^\s*(''?s\s+)?(residence|bungalow|bunglow|quarters?|বাসভবন)')))
      -- "a house at Baily Road under DMCH", "a hostel in Bakshibazar under DMC", "the MP Hostel of the
      -- Bangladesh National Parliament": a house or hostel at another place the compound owns. Its
      -- own hostel, mess, rest house or pump house ("hostel of Rajshahi Medical College", "rest
      -- house of District Jail") is inside it: kept. (The words between "of" and the phrase are
      -- the compound's place or a medical college's name.)
      or (pre ~ etl.bn_fold('\m(house|hostel|dormitory|mess|quarters?|residence)\M[^,;:()]{0,40}\m(at|in)\s+[^,;:()]{1,40}\m(of|under)\s+(the\s+)?([^\s,;:()]+\s+){0,3}$')
          and pre !~ etl.bn_fold('\m(at|in)\s+(the\s+)?(premises?|compound|campus|area|ground|level|floor)\M')
          and pre !~ etl.bn_fold('\m(pump|guard|generator|power|ware|green|store|switch|gate|boiler|sub-?station|transformer|gas|engine|garage|toilet|waiting|ticket|security)[ -]?house\M'))
      or pre ~ etl.bn_fold('\m(mp|members?''? of parliament)\s+hostel\M[^,;:()]{0,40}$') then 'residence'
  end
$$;

-- A title (or a record's location text) read for compound phrases: each phrase, where it starts
-- (in the lower-cased, folded text), up to 60 characters before it and 40 after, the last word before it (dm_norm'd; '' after punctuation or at
-- the start) and the refusal, if any. Medical colleges keep the words before the phrase (their name);
-- an abbreviation ("DMCH") is a named compound's (compound_named.tsv), never guessed from initials.
create or replace function etl.compound_fold(t text) returns text
language sql immutable parallel safe as $$
  select lower(regexp_replace(regexp_replace(etl.bn_fold(coalesce(t, '')), '[’‘`]', '''', 'g'), '\s+', ' ', 'g'))
$$;

drop function if exists etl.compound_hits(text);
create or replace function etl.compound_hits(t text)
returns table(kind text, phrase text, pos int, pre text, post text, lead text, refused text)
language plpgsql immutable parallel safe as $$
declare l text; k text; re text; n int; i int; p int;
begin
  if t is null then return; end if;
  l := etl.compound_fold(t);
  foreach k in array array['dc_office', 'judge_court', 'jail', 'circuit_house', 'police_lines', 'district_hospital',
                           'uhc', 'upazila_parishad', 'medical_college'] loop
    re := etl.bn_fold(etl.compound_kind_re(k));
    n := regexp_count(l, re);
    for i in 1 .. n loop
      p := regexp_instr(l, re, 1, i);
      pos := p;
      phrase := regexp_substr(l, re, 1, i);
      pre := substr(l, greatest(1, p - 60), p - greatest(1, p - 60));
      post := substr(l, p + length(phrase), 40);
      kind := k;
      lead := case when pre ~ '[\wঀ-৿]\s*$' then public.dm_norm(substring(pre from '([\wঀ-৿]+)\s*$')) else '' end;
      refused := etl.compound_refusal(k, pre, phrase, post);
      return next;
    end loop;
  end loop;
end $$;

-- A title that lists several places or offices ("and other offices", "different government
-- buildings of the district", "and other locations"), or a numbered or lettered list of works ("(1) … at Dacope UHC (2) pavement
-- from Amtala …": the items are often at different places), is not placed at one compound.
create or replace function etl.compound_multi_site(t text) returns bool
language sql immutable parallel safe as $$
  select lower(coalesce(t, '')) ~ '\m(different|various|other|several|all|respective)\s+(govt\.?\s+|government\s+)?(offices|office buildings|establishments|institutions|places|sites|upazilas|districts|government buildings|govt\.? buildings|hospitals|courts|jails)\M'
      or (lower(coalesce(t, '')) ~ '(^|[\s,;.])\(?(1|i|০১|১)\)' and lower(coalesce(t, '')) ~ '[\s,;.]\(?(2|ii|০২|২)\)')
      -- "and other locations" (not "various locations of the 2nd floor": one building)
      or lower(coalesce(t, '')) ~ '\mand\s+other\s+locations\M'
      or (coalesce(t, '') ~ '(^|[\s,;])A[.)]\s' and coalesce(t, '') ~ '[\s,;.]B[.)]\s')
$$;

-- The words that may stand right before a compound's phrase without naming another compound
-- ("repair of District Jail", "inside the Circuit House"); any other word must be a name of the
-- place the compound lies in.
create or replace function etl.compound_lead_ok(lead text, place_words text[]) returns bool
language sql immutable parallel safe as $$
  select lead = '' or lead = any (place_words)
      or lead = any (array(select public.dm_norm(etl.bn_fold(w)) from unnest(array[
           'of', 'at', 'in', 'the', 'inside', 'within', 'for', 'under', 'into', 'on', 'and', 'with', 'including', 'to', 'existing',
           'old', 'present', 'premises', 'campus', 'compound', 'whole', 'entire', 'main', 'building',
           'buildings', 'part', 'side', 'gate', 'wall', 'boundary', 'renovation', 'repair', 'repairing', 'maintenance', 'work',
           'works', 'painting', 'sanitary', 'electrical', 'civil', 'servicing', 'installation', 'supply', 'existing',
           'এর', 'ও', 'এবং', 'সহ', 'অভ্যন্তরে', 'ভিতরে']) w))
$$;

-- ------------------------------------------------------------------------------------------
-- Method 6, RHD roads (docs/LOCATE.md "Method 6 — RHD roads", card K7): RHD's own GIS. 6a draws a
-- record whose package number RHD's map of works (src.rhd_work_package, layer PMP_All) carries;
-- 6b cuts the km range a title gives out of the road line of the RHD road number it gives
-- (src.rhd_road_line, layer Highway_info_from_field_2025, chainage on every row).

-- A package number as the warehouse keys it (public.rhd_work_package.package_key: lower case, no
-- white space): e-GP writes "e-GP/01/PMP-RoadMajor/ACE/SZ/SYL/ 2022-2023" with stray spaces.
create or replace function etl.rhd_package_key(t text) returns text
language sql immutable parallel safe as $$
  select nullif(lower(regexp_replace(coalesce(t, ''), '\s', '', 'g')), '')
$$;

-- The RHD road numbers a text writes, as RHD's layer writes them: "N-03", "(R- 773)", "Z 1047",
-- "R-881_" → N3, R773, Z1047, R881. The letter stands alone ("Tower-2" is no road), except a capital
-- glued to a lower-case word with a dash ("KatiadiR-211", how e-GP titles lose a space). A lower-case
-- letter must be glued to its number or joined by a dash ("z-1034", "n-8", "z5857" are roads): one
-- followed only by a space is a split word ("yea r 2025"), the one such case in the RHD titles.
-- The number ends where the digits end, so N1 is never N10.
create or replace function etl.rhd_road_nos(t text) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct n order by n), '{}') from (
    select upper(m[1]) || m[2] as n
      from regexp_matches(coalesce(t, ''), '(?<![A-Za-z0-9])([NRZ])\s?[-_]?\s?0*([1-9][0-9]{0,3})(?![0-9])', 'g') m
    union all
    select upper(m[1]) || m[2]
      from regexp_matches(coalesce(t, ''), '(?<![A-Za-z0-9])([nrz])(?:\s?[-_]\s?)?0*([1-9][0-9]{0,3})(?![0-9])', 'g') m
    union all
    select m[1] || m[2]
      from regexp_matches(coalesce(t, ''), '(?<=[a-z])([NRZ])[-_]\s?0*([1-9][0-9]{0,3})(?![0-9])', 'g') m
  ) x
$$;

-- Method 9 on the uncoded units' roads (gate road_named_uncoded, card RD1; with
-- etl.road_title_lists_roads): a title that cites an RHD road number ("(Z-8804)", "N-8",
-- etl.rhd_road_nos) or names a road division is about RHD's road, not LGED's, whatever LGED road of
-- the upazila shares its ends (16 Galachipa works on "Golachipa-Badura-Sakharia Road (Z-8804)" were
-- linked to an LGED road of Amtali's unit).
create or replace function etl.road_title_rhd(t text) returns bool
language sql immutable parallel safe as $$
  select cardinality(etl.rhd_road_nos(t)) > 0 or coalesce(t, '') ~* '\mroads?\s+(sub-?)?division\M'
$$;

-- A chainage figure in metres, or null when it cannot be told: a decimal is km unless metres follow
-- ("Ch 5.900 Km", "Ch 0.5 m"); a whole number of 1000 or more is metres even when "km" follows
-- ("Ch. 7000 km to 133000km" is km 7 to 133), and so is one written with four digits or more
-- ("Ch. 0000 to 0500", "Ch 0200"); a smaller whole number needs its unit ("Ch 0-500m").
create or replace function etl.rhd_chainage_m(v text, unit text) returns int
language sql immutable parallel safe as $$
  -- (a figure past 1,000,000 km is no chainage: null, never an integer overflow; "2500034850")
  select case when x > 1000000000 then null else x::int end from (select case
    when v is null or v !~ '^\d+(\.\d+)?$' then null
    when v ~ '\.' then case when coalesce(unit, '') ~ '^(m|mtrs?|meters?|metres?)$' then round(v::numeric)
                            else round(v::numeric * 1000) end
    when v::numeric >= 1000 or length(v) >= 4 then v::numeric
    when unit = 'km' then v::numeric * 1000
    when coalesce(unit, '') ~ '^(m|mtrs?|meters?|metres?)$' then v::numeric
  end as x) s
$$;

-- The km ranges a title gives, in metres from the road's start (from_m = to_m for a point), in km
-- order. Forms, in order: plus chainage "Ch. 26+700 to 33+100", "07+100m"; chainage with its unit
-- "Ch.270-802m", "Ch 5.900 Km to 16.300 Km", "Ch. 22350m to 56500m"; "km 5 to km 9", "km 12-15" and
-- "5.9 km to 16.3 km"; a range of metres with no unit "16000 to 17000" (not years). Every range of a
-- list is read (card K7b): the ranges right after a "ch" or a "km" range, joined by "&", "and", a
-- comma or (after "ch") a space, are of the same form and take its unit ("Ch: 15.300 to 23.000 &
-- 39.900 to 43.000 km", "km 12-15 and 22-25", "ch. 8.280 to 8.320 8.720 to 8.765 km").
-- Only when these find nothing: the km ordinals of RHD's estimates, "8th Km p to 18th Km P", "3rd p
-- 4th p & 6th p km", "12th (P) km (Savar Gate) to 23rd (P) km": the Nth km is km N-1 to N, "to"
-- joins two into one range. An ordinal must have "km" in its group ("1st class bricks" is no km). A
-- bare length is never read ("3.00 KM portion", "7.5km connecting road"). One row ('unclear')
-- refuses the whole title, so a partly read list is never drawn as if it were the whole work: a
-- range that runs backwards, a figure beyond 1000 km or one whose unit cannot be told ("Ch 41 900m",
-- "Ch 24500 to 2500034850"), a range left unread right after one that was read ("… & 7+00 to 8+00"),
-- ordinals joined by "to" outside any km group, or ordinal km the chainage read does not reach.
create or replace function etl.rhd_km_ranges(t text)
returns table (seq int, from_m int, to_m int, form text)
language plpgsql immutable parallel safe as $$
declare
  l0 text; l text; o text; g text; m text[]; tok text[];
  f int[] := '{}'; tt int[] := '{}'; fm text[] := '{}';
  of_ int[] := '{}'; ot int[] := '{}';
  a int; b int; prev_from int; joined bool; n int; i int; hit bool; bad bool := false; cu text;
  plus text := '(\d{1,3})\s*\+\s*(\d{3}(?:\.\d+)?)';
  unit text := '\s*(km|mtrs?|meters?|metres?|m)?(?![a-z])';
  -- a whole figure (never cut short by backtracking) that is no ordinal ("ch. 302th p km")
  num text := '(\d+(?:\.\d+)?)(?!\.?\d)(?!\s?(?:st|nd|rd|th)(?![a-z]))';
  -- (the far end may repeat "ch" with a colon or a slash, or a road-point label: "56+235 km to ch:
  -- 56+735", "13+500 to Ch / 15+000", "lrp 014a ch 14+000 (gouachittra) to lrp 022a ch 22+300")
  sep text := '\s*(?:k?m(?![a-z]))?\.?\s*(?:\([^)]{0,60}\)\s*)?(?:to|-)\s*(?:lrp\s*\w{1,6}\s*)?(?:ch\s*[.:#/-]?\s*)?';
  -- a chainage range with its units: number, unit, number, unit
  chr text := num || unit || '\s*(?:\([^)]{0,60}\)\s*)?(?:to|-)\s*(?:ch\s*[.:#/-]?\s*)?' || num || unit;
  -- what joins the next range of a list to the one before it (a read one is marked "{ch:a:b}")
  chn text := '\{ch:([a-z]*):([a-z]*)\}\s*(?:\([^)]{0,60}\)\s*)?(?:[,&;]|and)?\s*(?:ch\s*[.:#/-]?\s*)?';
  km1 text := 'km\s*(\d+(?:\.\d+)?)\s*(?:to|-)\s*(?:km\s*)?(\d+(?:\.\d+)?)(?![\d.])(?:\s*km)?';
  km2 text := '(?<![\d.])(\d+(?:\.\d+)?)\s*km\s*(?:\([^)]{0,60}\)\s*)?(?:to|-)\s*(\d+(?:\.\d+)?)(?:st|nd|rd|th)?\s*km';
  kmn text := '\{km\}\s*(?:[,&;]|and)\s*(?:km\s*)?(\d+(?:\.\d+)?)\s*(?:km\s*)?(?:to|-)\s*(?:km\s*)?(\d+(?:\.\d+)?)(?![\d.])(?:st|nd|rd|th)?(?:\s*km)?';
  yr text := '^(19|20)\d\d$';
begin
  l0 := lower(coalesce(t, ''));
  l0 := translate(l0, '–—{}', '--()');
  -- "16thKm(p)", "25thp", "16thCh." : the ordinal apart from the word after it
  l0 := regexp_replace(l0, '(\d)(st|nd|rd|th)(?=[a-z])', '\1\2 ', 'g');
  l0 := regexp_replace(l0, '(?<![a-z])k\.\s?m\.?(?![a-z])|kilomet(?:er|re)s?|(?<![a-z])kms\.?', ' km ', 'g');
  l0 := regexp_replace(l0, 'km\.?(?![a-z])', ' km ', 'g');
  l0 := regexp_replace(l0, '(?<![a-z])(?:chainage|ch)(?![a-z])\.?', ' ch ', 'g');
  l := l0;

  -- plus chainage, ranges then points
  for m in select regexp_matches(l, plus || sep || plus, 'g') loop
    f := f || ((m[1]::int * 1000) + round(m[2]::numeric)::int);
    tt := tt || ((m[3]::int * 1000) + round(m[4]::numeric)::int); fm := fm || 'plus'::text;
  end loop;
  l := regexp_replace(l, plus || sep || plus, ' # ', 'g');
  for m in select regexp_matches(l, plus, 'g') loop
    a := (m[1]::int * 1000) + round(m[2]::numeric)::int;
    f := f || a; tt := tt || a; fm := fm || 'plus'::text;
  end loop;
  l := regexp_replace(l, plus, ' # ', 'g');

  -- chainage with a unit ("ch" first), each range marked with its units; then the ranges of the
  -- same list after it, one at a time (a nested list pattern backtracks out of time), each taking
  -- the unit before it when it gives none; then points
  for m in select regexp_matches(l, 'ch\s*[:#-]?\s*' || chr, 'g') loop
    a := etl.rhd_chainage_m(m[1], coalesce(m[2], m[4]));
    b := etl.rhd_chainage_m(m[3], coalesce(m[4], m[2]));
    if a is null or b is null then bad := true; end if;
    f := f || a; tt := tt || b; fm := fm || 'ch'::text;
  end loop;
  l := regexp_replace(l, 'ch\s*[:#-]?\s*' || chr, ' {ch:\2:\4} ', 'g');
  for i in 1 .. 100 loop
    exit when strpos(l, '{ch:') = 0;
    m := regexp_match(l, chn || chr);
    exit when m is null;
    if m[3] ~ yr and m[5] ~ '^((19|20)\d)?\d\d$' then
      -- (a year after the list ends it: "Ch 5.9 km to 16.3 km 2019-2020")
      l := regexp_replace(l, chn || chr, ' # ');
      continue;
    end if;
    cu := coalesce(nullif(m[2], ''), nullif(m[1], ''));
    a := etl.rhd_chainage_m(m[3], coalesce(m[4], m[6], cu));
    b := etl.rhd_chainage_m(m[5], coalesce(m[6], m[4], cu));
    if a is null or b is null then bad := true; end if;
    f := f || a; tt := tt || b; fm := fm || 'ch'::text;
    l := regexp_replace(l, chn || chr, ' {ch:' || coalesce(m[4], cu, '') || ':' || coalesce(m[6], m[4], cu, '') || '} ');
  end loop;
  l := regexp_replace(l, '\{ch:[a-z]*:[a-z]*\}', ' # ', 'g');
  for m in select regexp_matches(l, 'ch\s*[:#-]?\s*' || num || unit, 'g') loop
    a := etl.rhd_chainage_m(m[1], m[2]);
    if a is null then bad := true; end if;
    f := f || a; tt := tt || a; fm := fm || 'ch'::text;
  end loop;
  l := regexp_replace(l, 'ch\s*[:#-]?\s*' || num || unit, ' # ', 'g');

  -- "km 5 to km 9", "km 12-15", "5.9 km to 16.3 km" (the far end may be an ordinal: "0 km to 16th
  -- km"), then the ranges of the same list after them ("& 20.1 to 22 km"); a whole number of four
  -- digits is metres, as after "ch"
  for m in select regexp_matches(l, km1, 'g') loop
    a := etl.rhd_chainage_m(m[1], 'km'); b := etl.rhd_chainage_m(m[2], 'km');
    if a is null or b is null then bad := true; end if;
    f := f || a; tt := tt || b; fm := fm || 'km'::text;
  end loop;
  l := regexp_replace(l, km1, ' {km} ', 'g');
  for m in select regexp_matches(l, km2, 'g') loop
    a := etl.rhd_chainage_m(m[1], 'km'); b := etl.rhd_chainage_m(m[2], 'km');
    if a is null or b is null then bad := true; end if;
    f := f || a; tt := tt || b; fm := fm || 'km'::text;
  end loop;
  l := regexp_replace(l, km2, ' {km} ', 'g');
  for i in 1 .. 100 loop
    exit when strpos(l, '{km}') = 0;
    m := regexp_match(l, kmn);
    exit when m is null;
    a := etl.rhd_chainage_m(m[1], 'km'); b := etl.rhd_chainage_m(m[2], 'km');
    if a is null or b is null then bad := true; end if;
    f := f || a; tt := tt || b; fm := fm || 'km'::text;
    l := regexp_replace(l, kmn, ' {km} ');
  end loop;
  l := regexp_replace(l, '\{km\}', ' # ', 'g');

  -- a metre range with no unit or "ch" ("17th16000 to 17000"), not two years ("2019-2020")
  for m in select regexp_matches(l, '(?<![\d.])(\d{4,6})\s*(?:m(?![a-z]))?\s*(?:to|-)\s*(?:ch\s*)?(\d{4,6})(?![\d.])', 'g') loop
    if not (m[1] ~ yr and m[2] ~ yr) then
      f := f || m[1]::int; tt := tt || m[2]::int; fm := fm || 'm'::text;
    end if;
  end loop;
  l := regexp_replace(l, '(?<![\d.])(\d{4,6})\s*(?:m(?![a-z]))?\s*(?:to|-)\s*(?:ch\s*)?(\d{4,6})(?![\d.])', ' # ', 'g');

  -- a range left right after a read one ("# & 7+00 to 8+00", "# and 4050 to #", "# 343.380343.380
  -- to 344.000"), years apart ("2019-2020", "2019-20")
  l := regexp_replace(l, '(?<![\d.])(?:19|20)\d\d\s*(?:to|-)\s*(?:(?:19|20)\d\d|\d\d)(?![\d.])', ' ', 'g');
  if strpos(l, '#') > 0 and l ~ ('#\s*(?:k?m(?![a-z]))?\.?\s*(?:\([^)]{0,60}\)\s*)?(?:[,&;]|and)?\s*(?:ch\s*[.:#/-]?\s*)?(?:lrp\s*\w{1,6}\s*)?'
          || '\d+(?:\.\d+)?\s*(?:\+\s*\d+(?:\.\d+)?)?\s*(?:k?m(?![a-z]))?\s*(?:to|-)\s*(?:ch\s*[.:#/-]?\s*)?\d') then
    bad := true;
  end if;
  -- a chainage figure left unread ("Ch.12700L/S", "Ch 113621LRP113084"), an ordinal apart
  if l ~ ('ch\s*[.:#/-]?\s*' || num) then bad := true; end if;
  -- a point read, then words and "to" a figure: a range with a landmark between ("Ch.0000 Kajla to
  -- Ch. 7600", "Ch 0000 Wapda More to 2000 Rajdharpur")
  if l ~ '#[a-z\s.,''()/-]{0,40}\mto\M\s*(?:ch\s*[.:#/-]?\s*)?[\d#]' then bad := true; end if;

  -- the km ordinals, read on the whole text: <N> an ordinal, {N} a whole number before "km"
  o := regexp_replace(l0, '(\d{1,3})\s*(?:st|nd|rd|th)(?![a-z])(?:\s*\(\s*p(?:art)?\s*\)|\s*p(?:art)?(?![a-z]))?', ' <\1> ', 'g');
  o := regexp_replace(o, '\(\s*p(?:art)?\s*\)|(?<![a-z])p(?:art)?(?![a-z])', ' ', 'g');
  o := regexp_replace(o, '(?<![\d.<{])(\d{1,3})\s+km', ' {\1} km', 'g');
  for m in select regexp_matches(o,
      '((?:<\d+>|\{\d+\})(?:(?:\s|[,&.;()/-]|km|and|to|\([^)<>{}]{0,60}\))*(?:<\d+>|\{\d+\}))*(?:\s*\)?\s*km)?)', 'g') loop
    g := m[1];
    -- (ordinals joined by "to" with no "km" in their group, "… guide post at 7th(p) to 12th(p)":
    -- a stretch the read below would leave out)
    if g !~ 'km' and g ~ '<\d+>\s*(?:to|-)\s*<\d+>' then bad := true; end if;
    continue when g !~ 'km' or g !~ '<\d+>';
    -- (a landmark in brackets joins nothing: "12th km (Bus-stand) 13th km")
    g := regexp_replace(g, '\([^)]*\)', ' ', 'g');
    prev_from := null; joined := false;
    for tok in select regexp_matches(g, '[<{](\d+)[>}]|(to|-)', 'g') loop
      if tok[2] is not null then
        joined := prev_from is not null;
      else
        n := tok[1]::int;
        if joined then
          ot[array_length(ot, 1)] := n * 1000;
        else
          of_ := of_ || (greatest(n - 1, 0) * 1000); ot := ot || (n * 1000);
        end if;
        prev_from := n; joined := false;
      end if;
    end loop;
  end loop;

  if coalesce(array_length(f, 1), 0) = 0 then
    f := of_; tt := ot; fm := array_fill('ordinal'::text, array[coalesce(array_length(of_, 1), 0)]);
  else
    -- every ordinal km must overlap a range read (within 1 km), or the read is partial
    for i in 1 .. coalesce(array_length(of_, 1), 0) loop
      hit := false;
      for k in 1 .. array_length(f, 1) loop
        if of_[i] <= tt[k] + 1000 and ot[i] >= f[k] - 1000 then hit := true; end if;
      end loop;
      if not hit then bad := true; end if;
    end loop;
  end if;

  for i in 1 .. coalesce(array_length(f, 1), 0) loop
    if f[i] is null or tt[i] is null or f[i] > tt[i] or tt[i] > 1000000 then bad := true; end if;
  end loop;
  if bad and coalesce(array_length(f, 1), 0) > 0 then
    seq := 1; from_m := null; to_m := null; form := 'unclear'; return next; return;
  end if;
  return query select (row_number() over (order by x.ua, x.ub, x.ui))::int, x.ua, x.ub, x.uf
                 from unnest(f, tt, fm) with ordinality x(ua, ub, uf, ui);
end $$;

-- How far a km figure on an RHD road can be off, each way, in metres: 300 m, or 1.5% of the km
-- (the posts drift along a long road). docs/LOCATE.md method 6; the gate's landmark calibration
-- measures it.
create or replace function etl.rhd_band_m(km numeric) returns int
language sql immutable parallel safe as $$
  select greatest(300, round(coalesce(km, 0) * 15))::int
$$;

-- Whether line a lies within m metres of area b, fast: nearer than m / 111.32 km in degrees is
-- near (a degree is at most 111.32 km); farther than m / 95 km is far (a degree is at least 99 km
-- anywhere in Bangladesh, which lies below 27 N); only what is left is measured on the sphere.
-- (Step 37 ran out of time measuring every line against whole upazila and district outlines; and
-- st_intersects throws on a collection of overlapping outlines, st_dwithin does not.)
create or replace function etl.rhd_near(a geometry, b geometry, m float8) returns bool
language sql immutable parallel safe as $$
  select st_dwithin(a, b, m / 111320.0)
      or (st_dwithin(a, b, m / 95000.0) and st_dwithin(a::geography, b::geography, m))
$$;

-- ------------------------------------------------------------------------------------------
-- Method 11, LGED's urban schemes (docs/LOCATE.md "Method 11 — LGED urban schemes", card LG1).
-- LGED's urban programme (LGCRRP) numbers a package LGCRRP/<town>/<year>/W-<number>; e-GP and the
-- programme's own site write the same number with other spacing, dashes, commas, zero padding,
-- "Pourashava" or not, and town spellings a letter or two apart. etl.lgcrrp_key reads the parts
-- both sides share: the prefix (the first part, letters only), the town (the second part, letters
-- only, a trailing POURASHAVA / PAURASHAVA / MUNICIPALITY / CITYCORPORATION / CC / PS dropped), the
-- year (the first "20yy-yy", "20yy-20yy" or "20yy/yy", as 20yy-yy), the kind (letters right before
-- the closing number; '?' when there are none), the number (zero padding dropped) and a one-letter
-- suffix ('' when none). Null parts when there is no year or no number at the end. When the parts
-- before the year have no '/' between prefix and town ("LGCRRP-NABIGANJ-2022-23"), dashes and
-- spaces split them. Step 37_lgcrrp confirms a town spelling a letter or two off by the contract
-- amount; this function only reads.
create or replace function etl.lgcrrp_key(p text, out prefix text, out town text, out year text,
                                          out kind text, out num int, out suf text)
language plpgsql immutable parallel safe as $f$
declare
  yre constant text := '(20\d\d)\s*[-/]\s*(?:20)?(\d\d)(?!\d)';
  s text; y text[]; head text; tail text; t text[]; parts text[];
begin
  s := translate(upper(coalesce(p, '')), E'\\–—_,', '/---/');
  y := regexp_match(s, yre);
  if y is null then return; end if;
  head := left(s, regexp_instr(s, yre) - 1);
  tail := substr(s, regexp_instr(s, yre, 1, 1, 1));
  t := regexp_match(tail, '([A-Z]*)[\s./-]*0*(\d+)\s*([A-Z]?)[\s.]*$');
  if t is null or length(t[2]) > 9 then return; end if;
  parts := array(select regexp_replace(x, '[^A-Z]', '', 'g') from unnest(string_to_array(head, '/')) with ordinality u(x, i)
                  where regexp_replace(x, '[^A-Z]', '', 'g') <> '' order by i);
  if cardinality(parts) = 0 then return; end if;
  prefix := parts[1];
  town := coalesce(parts[2], '');
  if town = '' then
    parts := array(select regexp_replace(x, '[^A-Z]', '', 'g') from unnest(regexp_split_to_array(head, '[-/ ]+')) with ordinality u(x, i)
                    where regexp_replace(x, '[^A-Z]', '', 'g') <> '' order by i);
    if cardinality(parts) >= 2 then prefix := parts[1]; town := parts[2]; end if;
  end if;
  town := coalesce(nullif(regexp_replace(town, '(POURASHAVA|PAURASHAVA|MUNICIPALITY|CITYCORPORATION|CC|PS)$', ''), ''), town);
  year := y[1] || '-' || y[2];
  kind := coalesce(nullif(t[1], ''), '?');
  num := t[2]::int;
  suf := t[3];
end
$f$;

-- A DeshMap record's package number is the urban programme's when its prefix is LGCRRP give or
-- take two letters ("LGCRP", "LGCCRRP"); "LGED/…" and the other programmes' numbers are not.
create or replace function etl.lgcrrp_prefix_ok(prefix text) returns bool
language sql immutable parallel safe as $$
  select coalesce(levenshtein(prefix, 'LGCRRP') <= 2, false)
$$;

-- Part 3 of the check: the drawn length (on the sphere) within 0.8 to 1.25 of the length the scheme
-- states. Null when there is nothing to compare (markers only, no stated length, no drawn line):
-- then this part does not refuse.
create or replace function etl.lgcrrp_length_ok(n_lines int, stated_m float8, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select case when coalesce(n_lines, 0) > 0 and stated_m > 0 and drawn_m > 0
              then drawn_m / stated_m between 0.8 and 1.25 end
$$;

-- The three-part check of one scheme's drawing against the work it is matched to, first refusal
-- that applies: (1) the town engineer ticked the drawing as correct; (a point outside Bangladesh's
-- box is refused here too); (2) the whole drawing (every line, every marker) lies inside one upazila
-- DeshMap holds for the work (none known: refused); (3) the drawn length agrees with the stated one
-- where both exist.
-- 'lgcrrp_scheme' passes.
create or replace function etl.lgcrrp_verdict(geo_tags_correct bool, in_bangladesh_box bool, has_upazila bool,
                                              all_inside bool, length_ok bool) returns text
language sql immutable parallel safe as $$
  select case when geo_tags_correct is not true then 'lgcrrp_not_marked_correct'
              when in_bangladesh_box is not true then 'lgcrrp_outside_bangladesh'
              when not coalesce(has_upazila, false) then 'lgcrrp_no_upazila'
              when all_inside is not true then 'lgcrrp_outside_upazila'
              when length_ok is false then 'lgcrrp_length_differs'
              else 'lgcrrp_scheme' end
$$;

-- The second, independent signal: how far the engineer's nearest photo position is from the
-- drawing. A within 100 m; B no photo position; C 100 to 500 m; D every photo over 500 m. Which
-- tiers are drawn is the gate's threshold (app.loc_gate 'lgcrrp_scheme', key "tiers").
create or replace function etl.lgcrrp_photo_tier(nearest_m float8) returns text
language sql immutable parallel safe as $$
  select case when nearest_m is null then 'B' when nearest_m <= 100 then 'A' when nearest_m <= 500 then 'C' else 'D' end
$$;

-- The district the site names for a scheme against the district of the upazila the drawing lies
-- in: a town name stands in two districts (Durgapur, Faridpur, Gopalpur, Pirganj, Sherpur,
-- Shibganj) and the package key has no district. Letters only, lower case, the site's spellings
-- made BBS's ("…gonj" for "…ganj", Laxmipur, Jhalokathi …). Unknown on either side: not agreeing.
create or replace function etl.lgcrrp_district_key(name text) returns text
language sql immutable parallel safe as $$
  select case k when 'laxmipur' then 'lakshmipur' when 'jhalokathi' then 'jhalokati'
                when 'khagrachari' then 'khagrachhari' when 'moulovibazar' then 'moulvibazar'
                when 'netrokona' then 'netrakona' when 'panchagar' then 'panchagarh'
                when 'chapainawabganj' then 'chapainababganj' else k end
    from (select regexp_replace(regexp_replace(lower(name), '[^a-z]', '', 'g'), 'gonj$', 'ganj') as k) x
   where nullif(x.k, '') is not null
$$;
create or replace function etl.lgcrrp_district_agrees(site_district text, place_district text) returns bool
language sql immutable parallel safe as $$
  select coalesce(etl.lgcrrp_district_key(site_district) = etl.lgcrrp_district_key(place_district), false)
$$;

-- The ward numbers a scheme's name gives ("ward no. 09", "Ward No08", "wardno09", "word no 08",
-- "ward 3 & 4", "ward no 2, 5"), as a sorted set. The site's names lost their dashes, so a range
-- ("ward no 1-9" became "19") is not read as one; a number followed by a unit ("ward no 05, 50 m")
-- is a length, not a ward. Since the third gate read, a pair that lost its dash ("Ward No 0103",
-- "Ward No0305": four digits, two wards of two each, the second past the first) is two wards.
create or replace function etl.lgcrrp_name_wards(name text) returns int[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct d order by d), '{}')
    from (select d::int as d
            from regexp_matches(coalesce(name, ''),
                   '\m(?:ward|word)s?\s*(?:no|nos|number)?\s*[.:]?\s*((?:\d{1,2}(?!\d|\s*(?:m|mtr|meter|metre|ft|km|nos?)\M)\s*(?:,|&|and)?\s*)+)', 'gi') m
           cross join lateral regexp_split_to_table(m[1], '[^0-9]+') d
           where d <> '' and d::int > 0
          union all
          select unnest(array[m[1]::int, m[2]::int])
            from regexp_matches(coalesce(name, ''),
                   '\m(?:ward|word)s?\s*(?:no|nos|number)?\s*[.:]?\s*(\d{2})(\d{2})(?!\d|\s*(?:m|mtr|meter|metre|ft|km|nos?)\M)', 'gi') m
           where m[1]::int > 0 and m[2]::int > m[1]::int) x
$$;

-- How many separate pieces a scheme's name lists (since the second gate read), counted
-- conservatively: when in doubt, several. The most of: lettered or numbered sub-items ("(a)", "a)",
-- "A)", "A. … B.", "(i)", "ii)", "(1)"; one alone is the scheme's own number in the title);
-- stretches "… to …" (not a number "to" a number, not "up to", "next to", "adjacent to" and the
-- like); chainages from zero (each separate piece has its own zero: "Ch 0+1300 to 2540" goes on
-- along the same road); lengths "L 25 m"; places "in front of" or "opposite", or one such (or
-- "near", "at") naming "X and Y". A link, branch or connecting road joins the road it serves, so
-- its own stretch and chainage add no separate piece; a road and its drain, one length each, run
-- side by side: one piece. A single piece is 1; null when there is no name.
create or replace function etl.lgcrrp_name_pieces(name text) returns int
language plpgsql immutable parallel safe as $$
declare n text; items int; tos int; chs int; fronts int; ls int; link_to int; link_ch int;
begin
  if nullif(btrim(name), '') is null then return null; end if;
  select count(distinct lower(regexp_replace(coalesce(x[1], x[2], x[3]), '[^a-z0-9]', '', 'gi'))) into items
    from regexp_matches(name, '(\(\s*(?:[a-h]|i{1,3}|iv|vi{0,3}|\d{1,2})\s*\))|(?:^|[\s,;.])((?:[a-h]|i{1,3}|iv|vi{0,3})\))|(?:^|[\s,;])([A-H]\.)(?=\s)', 'gi') x;
  n := regexp_replace(name, '([0-9.]|link|road|drain|lane|part|length)(ch)(?=[.:\s]*[0-9])', '\1 \2', 'gi');
  -- the stretch and the chainage each link word brings (the text up to the next link word)
  n := regexp_replace(n, '([0-9]m?)\s*,\s*(?=0+\.0*[1-9]|0{2,}[1-9])', '\1, ch ', 'gi');
  select count(*) filter (where seg ~* '^[^;()]{0,80}\mto\M'), count(*) filter (where seg ~* '^[^;]{0,80}\mch[.:\s]*\(?\s*0')
    into link_to, link_ch
    from unnest((regexp_split_to_array(n, '\m(?:link|branch|connecting)', 'i'))[2:]) seg;
  n := regexp_replace(name, '[0-9][0-9.]*\s*m?\s*(?:to|upto)\s*(?:ch[.:\s]*)?[0-9]', ' ', 'gi');
  n := regexp_replace(n, '\m(?:up|next|adjacent|beside|besides|opposite|close|parallel|attached|due|connecting|connected|according|leading|lead|way|going|linked|front)\s+to\M', ' ', 'gi');
  select count(*) - link_to into tos from regexp_matches(n, '\mto\M', 'gi');
  n := regexp_replace(name, '([0-9.]|link|road|drain|lane|part|length)(ch)(?=[.:\s]*[0-9])', '\1 \2', 'gi');
  n := regexp_replace(n, '(\mch[.:\s]*0+(?:\.0+)?)\s*m?\s*(?:(?:to|upto)\s*(?:ch[.:\s]*)?|ch[.:\s]*)(?=[0-9])', '\1', 'gi');
  n := regexp_replace(n, '([0-9]m?)\s*,\s*(?=0+\.0*[1-9]|0{2,}[1-9])', '\1, ch ', 'gi');
  n := regexp_replace(n, '\m(?:effective|total)\s*(?:length|chainage|ch)?[.:=\s]*[0-9]', ' ', 'gi');
  select count(*) - link_ch into chs from regexp_matches(n, '\m(?:chainage|ch)[.:\s]*\(?\s*0', 'gi');
  select count(*) into ls from regexp_matches(name, '\mL\s*[=:]?\s*\d{1,4}(?:\.\d{1,2})?\s*m\M', 'g');
  -- "Road L160.00m Drain L160.00m", "Road (Ch0118m) Drain (Ch0113.45m)": one piece, side by side
  if chs + ls = 2 and name ~* '\mroads?\M' and name ~* '\mdrains?\M' then chs := 1; ls := 0; end if;
  select count(*) into fronts from regexp_matches(name, '\m(?:in\s*front|infront|opposite)\M', 'gi');
  if name ~* '\m(?:in\s*front(?:\s+of)?|infront(?:\s+of)?|opposite(?:\s+of)?|near|at)\s+(?!wards?\M|words?\M|w\d)[^,;()]{2,60}?\s(?:and|&)\s' then
    fronts := greatest(fronts, 2);
  end if;
  return greatest(1, case when items >= 2 then items else 1 end, tos, chs, ls, fronts);
end $$;

-- A scheme that is no site of its own, for a line as for a marker (since the third gate read): the
-- environmental and social safeguard items (sector or sub-sector "E&S Safeguard", "Environmental
-- (and Social) Management work(s)", "Environment Management for …", "Social Management"), the
-- mechanical and electrical works of a subproject, the site's own facilities ("General site
-- facilities", "General, Site Facilities and Safety") and signboards. Such an item is booked against
-- the road of another item of the package, or against none, so its drawing is no work someone could
-- find; a name that ties it to one road ("… road (Ch 0.00500) (Environmental Management Work)") is
-- refused all the same: the road's own item draws the road.
create or replace function etl.lgcrrp_line_not_site(sector text, sub_sector text, scheme_name text) returns bool
language sql immutable parallel safe as $$
  select coalesce(sector, '') ~* '^\s*E\s*&\s*S\M' or coalesce(sub_sector, '') ~* '^\s*E\s*&\s*S\M'
      or coalesce(sector, '') ~* '^(mechanical|electrical)\s+works?' or coalesce(sub_sector, '') ~* '^(mechanical|electrical)\s+works?'
      or coalesce(scheme_name, '') ~* '(site\s+facilit|sign\s*-?\s*board|safeguard|\mE\s*&\s*S\M)'
      or coalesce(scheme_name, '') ~* '\m(environment(al)?|social)\s*(and\s+|&\s*)?(social\s*)?management'
$$;

-- A marker-only scheme that is not a place to put a pin on: an item that is no site of its own
-- (etl.lgcrrp_line_not_site); and (since the first gate read) a name that gives no
-- single place: "different / various / several / multiple places (locations, areas, spots, sites,
-- wards, roads, mohallas)", "as per (the) (site) list", two or more ward numbers, "all wards",
-- "(19) no ward" (a count of wards), "ward no 1 to 9"; or a plural item (markets, drains, roads,
-- lights, meters, tube wells, toilets, culverts, dustbins, poles, lamps) with no word that names
-- where (at, near, beside, in front of, opposite, adjacent, behind, inside); or (since the second
-- read) a name of two or more pieces (etl.lgcrrp_name_pieces), and (since the third) a count of
-- two or more items at two chainages or more ("02nos … at ch.460.0m ch,1790.0m"): one marker cannot place them. The
-- marker then shows where the item was booked, not a work someone could find.
create or replace function etl.lgcrrp_marker_not_site(sector text, sub_sector text, scheme_name text) returns bool
language sql immutable parallel safe as $$
  select etl.lgcrrp_line_not_site(sector, sub_sector, scheme_name)
      or coalesce(scheme_name, '') ~* '\m(different|diffrent|various|several|multiple)\s+(places?|locations?|areas?|spots?|points?|sites?|wards?|roads?|mohall?as?|moholl?as?)\M'
      or coalesce(scheme_name, '') ~* '\mas\s+per\s+(the\s+)?(site\s+)?list'
      or cardinality(etl.lgcrrp_name_wards(scheme_name)) >= 2
      or coalesce(scheme_name, '') ~* '\mall\s+wards?\M|\(?\m\d{1,3}\s*\)?\s*nos?\.?\s*wards?\M|\mwards?\s*(no\.?)?\s*\d{1,2}\s*(to|upto)\s*\d{1,2}\M'
      or (coalesce(scheme_name, '') ~* '\m(markets|drains|roads|lights|meters|miters|tube\s*wells|tubewells|toilets|culverts|dustbins|poles|lamps)\M'
          and coalesce(scheme_name, '') !~* '\m(at|near|beside|besides|infront|front|opposite|adjacent|behind|inside)\M')
      or coalesce(etl.lgcrrp_name_pieces(scheme_name), 1) >= 2
      -- "Box Culvert Work 02nos … at ch.460.0m ch,1790.0m": two or more items at two chainages or more
      or (coalesce(scheme_name, '') ~* '\m0*[2-9]\s*nos\M'
          and (select count(*) from regexp_matches(coalesce(scheme_name, ''), '\mch[.:,\s]*\(?\s*\d', 'gi')) >= 2)
$$;

-- The length unit the scheme states, as a length or not: a metre or kilometre unit is one; a count
-- ("nos", "each", "number"), an area ("sqm") or a lump sum is not, and the stated figure is then no
-- length to compare. Null: no unit stated.
create or replace function etl.lgcrrp_unit_is_length(unit text) returns bool
language sql immutable parallel safe as $$
  select case when nullif(btrim(unit), '') is null then null
              else lower(btrim(unit)) ~ '^(m|mtr|rm|rmt|r\.?m\.?|meters?|metres?|running\s+met(er|re)s?|km|kilomet(er|re)s?)$' end
$$;

-- One number of a scheme name's chainage or total as the site wrote it, in metres: 0 for a chainage
-- of zeros only (a start), null when it cannot be read reliably. The site's names lost every dash
-- and plus, so "Ch 0.00-300.00" became "Ch 0.00300.00" and "0+000-0+300" became "00000300": a
-- number that starts at zero is read as its end once the leading zeros and points are taken off.
-- A number that does not start at zero is read only where a plain length is expected (a total),
-- with at most four digits before the point. Not read: an end with three decimals (a kilometre
-- reading), an end under 10 m.
create or replace function etl.lgcrrp_read_m(run text, plain_ok bool) returns numeric
language plpgsql immutable parallel safe as $$
declare t text := regexp_replace(coalesce(run, ''), '[\smM]', '', 'g'); e text;
begin
  if t ~ '^0' then
    e := regexp_replace(t, '^[0.]*', '');
    if e = '' then return 0; end if;
  elsif plain_ok and coalesce(run, '') !~ '\d\s+\d' then
    e := t;
  else
    return null;
  end if;
  if e !~ '^\d{1,4}(\.\d{0,2})?$' and e !~ '^\d{1,4}\.$' then return null; end if;
  if rtrim(e, '.')::numeric < 10 then return null; end if;
  return rtrim(e, '.')::numeric;
end $$;

-- A chainage section that does not start at zero, as the site wrote it without its dash, in
-- metres (end - start), or null when it cannot be split one way only (since the second gate read).
-- "Ch. 250420m" was "250-420" (170 m): of its splits only 250 | 420 has a start of two digits or
-- more, an end of at least as many digits that does not begin with 0, and an end past the start.
-- Where a space or an "m" stands between two numbers ("Ch 210 590", "Ch.150m210m"), only that split
-- is tried. A run that is itself one number ("Ch 1250.00", "at Ch 140.00m") is no section.
create or replace function etl.lgcrrp_read_section(run text) returns numeric
language plpgsql immutable parallel safe as $$
declare r text := btrim(regexp_replace(coalesce(run, ''), '[mM]', ' ', 'g')); t text; i int; x text; y text; got numeric; n int := 0;
  st constant text := '^[1-9]\d{1,3}(\.\d{1,2})?$'; en constant text := '^[1-9]\d{0,3}(\.\d{1,2})?$';
begin
  if r ~ '\d\s+[\d.]' then
    if cardinality(regexp_split_to_array(r, '\s+')) <> 2 then return null; end if;
    x := rtrim(split_part(regexp_replace(r, '\s+', ' ', 'g'), ' ', 1), '.');
    y := rtrim(split_part(regexp_replace(r, '\s+', ' ', 'g'), ' ', 2), '.');
    if x ~ st and y ~ en and y::numeric - x::numeric >= 10 then return y::numeric - x::numeric; end if;
    return null;
  end if;
  t := regexp_replace(r, '\s', '', 'g');
  if t ~ '^\d{1,4}(\.\d{0,2})?$' or t !~ '^[0-9.]+$' or length(regexp_replace(t, '[^0-9]', '', 'g')) < 5 then return null; end if;
  for i in 2 .. length(t) - 1 loop
    x := rtrim(left(t, i), '.'); y := substr(t, i + 1);
    if x ~ st and y ~ en and length(split_part(x, '.', 1)) <= length(split_part(y, '.', 1)) and y::numeric > x::numeric then
      n := n + 1; got := y::numeric - x::numeric;
    end if;
  end loop;
  return case when n = 1 and got >= 10 then got end;
end $$;

-- The length a scheme's name states, in metres, or null when it cannot be read reliably (then no
-- refusal follows from it). Its totals ("Total Length 147.00m", "Effective length 222m", "Total
-- Ch. 0000280m"; several are added; "L 25.00 m", "L=120 m", "(L270m)") and the sum of its other
-- chainages: from zero ("Ch. 0090", "Ch 0030.00", "ch00.30.00m", "Ch.0.00640.m", "Ch.0.00m92.00m",
-- "Ch0. 00.00  300.00m", "Ch00.00Ch147.00m", "ch0.00m to Ch 610.00m", "ch0.00m to 108.0m",
-- "Link 0.0075.0m", "Link 90m", "Branch 0.0060.0, 0.0030.00", "Ch.00193m.LinkCh.00176m"); since
-- the second gate read, also sections not from zero, end - start ("Ch. 250420m", "Ch 10.00 to
-- 50.00", "Ch550Ch700"; etl.lgcrrp_read_section), and a plain "Ch 300m" as 0 to 300 when it is
-- the name's only chainage, has three digits at most, and no word makes it a position ("at",
-- "from", "upto", "to", "starting" before it, "starting" or "from" after it). When totals and chainages are both there they must restate each other (within 1%), else the
-- name is not read. Nor is a name with a road and a drain and two lengths or more (the drawing may
-- follow either). Of three chainages or more, a last one that is the sum of the others (within 1%)
-- is the name's total, not one more part ("(Ch 0.001710.00m) … (Ch0.00140.00) … (Ch.
-- 0.001850.00m)"). A "link" or "branch" with a number not from zero and no unit ("Link1", "Link 2
-- road") is a label. Not read (the whole name then gives no length): a position ("at Ch 140.00m",
-- "Ch.72.00m starting from …"), a run that splits more ways than one, any number lgcrrp_read_m
-- cannot read. (Since the third read, a bracket may open after the chainage word: "Ch. (0.00621.00
-- m)", "ch(00170m)", "Ch (072m)"; a plain "Length 372.00 m" is a total, and "Length" twice or more
-- is added up only when the name lists that many pieces (etl.lgcrrp_name_pieces), else not read;
-- "(Road Safety Work)" names no road.) The lengths come as an array: one, the name's length; two,
-- its chainages and its totals when they do not restate each other (etl.lgcrrp_name_split_ok).
create or replace function etl.lgcrrp_name_lengths(name text) returns numeric[]
language plpgsql immutable parallel safe as $$
declare
  n text; m text[]; v numeric; w numeric; totals numeric := 0; n_tot int := 0; chs numeric := 0; n_ch int := 0; parts numeric[] := '{}';
  plain bool := false; n_frag int := 0;
  num constant text := '([0-9](?:[0-9.]|\s+(?=[0-9.])|[mM](?=\.?[0-9]))*)';
begin
  if name is null then return null; end if;
  -- "…LinkCh.00176m", "Ch00.00Ch147.00m", "DrainCh170": a chainage glued to the number or word before
  -- it (not "Branch 0.0060.0", nor "each 10 m")
  n := regexp_replace(name, '([0-9.]|link|road|drain|lane|part|length)(ch)(?=[.:\s]*[0-9])', '\1 \2', 'gi');
  -- "Ch 0.00 (m) (to) (Ch) 147.00": a range from zero written as two numbers, as one
  n := regexp_replace(n, '(\mch[.:\s]*0+(?:\.0+)?)\s*m?\s*(?:(?:to|upto)\s*(?:ch[.:\s]*)?|ch[.:\s]*)(?=[0-9])', '\1', 'gi');
  -- "Ch550Ch700": a range not from zero written as two chainages, as "Ch550 to 700"
  n := regexp_replace(n, '(\mch[.:\s]*[1-9][0-9.]*)\s*m?\s*ch[.:\s]*(?=[1-9])', '\1 to ', 'gi');
  -- "Branch 0.0060.0, 0.0030.00", "Ch.546.00800.00,900.00972.00": one more chainage after a comma
  n := regexp_replace(n, '([0-9]m?)\s*,\s*(?=0+\.0*[1-9]|0{2,}[1-9])', '\1, ch ', 'gi');
  n := regexp_replace(n, '(\mch[.:\s]*[0-9][0-9.]*m?)\s*,\s*(?=[1-9])', '\1, ch ', 'gi');
  for m in select regexp_matches(n, '\m(?:effective|total)\s*(?:length|chainage|ch)?[.:=\s]*' || num || '\s*(km)?', 'gi') loop
    v := etl.lgcrrp_read_m(m[1], true);
    if v is null then return null; end if;
    totals := totals + case when m[2] is not null then v * 1000 else v end;
    n_tot := n_tot + 1;
  end loop;
  n := regexp_replace(n, '\m(?:effective|total)\s*(?:length|chainage|ch)?[.:=\s]*' || num, ' ', 'gi');
  -- "Length 372.00 m" (since the third read); twice or more only for a name of as many pieces
  if (select count(*) from regexp_matches(n, '\mlength\s*[=:-]?\s*\d', 'gi')) >= 2
     and coalesce(etl.lgcrrp_name_pieces(name), 1) < 2 then return null; end if;
  for m in select regexp_matches(n, '\mlength\s*[=:-]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*(km|m)\M', 'gi') loop
    v := case when lower(m[2]) = 'km' then m[1]::numeric * 1000 else etl.lgcrrp_read_m(m[1], true) end;
    if v is null then return null; end if;
    totals := totals + v;
    n_tot := n_tot + 1;
  end loop;
  n := regexp_replace(n, '\mlength\s*[=:-]?\s*\d{1,4}(?:\.\d{1,2})?\s*(?:km|m)\M', ' ', 'gi');
  -- groups: 1 a word before that makes it a position, 2 the word, 3 the number, 4 its unit, 5 a
  -- "to" and 6 the number it runs to, 7 a word after that makes it a position
  for m in select regexp_matches(n, '(\m(?:at|from|upto|to|starting|st)[.:]?\s*)?\m(chainage|ch|link|branch)[.:\s]*\(?\s*' || num
                                    || '(\s*(?:m|mtr|meters?|metres?)\M)?(\s*m?\s*(?:to|upto)\s*(?:ch[.:\s]*)?' || num || ')?'
                                    || '(\s*(?:starting|start|from)\M)?', 'gi') loop
    if lower(m[2]) in ('link', 'branch') and m[3] !~ '^0' then
      -- "Link 90m" is a length; "Link1", "Link 2 road" a link's label
      if m[4] is null or m[5] is not null then continue; end if;
      v := etl.lgcrrp_read_m(m[3], true);
    elsif m[5] is not null then
      -- "Ch 10.00 to 50.00": a section
      v := etl.lgcrrp_read_m(m[3], true); w := etl.lgcrrp_read_m(m[6], true);
      v := case when w - v >= 10 then w - v end;
    elsif m[3] ~ '^0' then
      v := etl.lgcrrp_read_m(m[3], false);
    else
      v := etl.lgcrrp_read_section(m[3]);
      -- "Ch 300m": three digits at most (four may be a section that lost its dash, "Ch.2090" for
      -- 20-90), no word that makes it a position, and alone (beside other chainages it may be a
      -- position: "Xdrain Ch.100m … road Ch 0-2025")
      if v is null and m[1] is null and m[7] is null and regexp_replace(m[3], '[\smM]', '', 'g') ~ '^[1-9]\d{0,2}(\.\d{1,2})?$' then
        v := etl.lgcrrp_read_m(m[3], true); plain := true;
      end if;
    end if;
    if v is null then return null; end if;
    n_frag := n_frag + 1;
    if v > 0 then parts := parts || v; end if;
  end loop;
  if plain and n_frag > 1 then return null; end if;
  n_ch := cardinality(parts);
  chs := coalesce((select sum(x) from unnest(parts) x), 0);
  -- a last chainage that is the sum of the others is the total
  if n_ch >= 3 and abs(parts[n_ch] - (chs - parts[n_ch])) <= 0.01 * parts[n_ch] then
    chs := parts[n_ch];
  end if;
  for m in select regexp_matches(n, '\mL\s*[=:]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*m\M', 'g') loop
    v := etl.lgcrrp_read_m(m[1], true);
    if v is null then return null; end if;
    totals := totals + v;
    n_tot := n_tot + 1;
  end loop;
  -- a road and a drain, each with its length ("Road Ch 00.00Ch 452.00m … Drain Ch 00.00Ch
  -- 355.00m"): they mostly run side by side, and the drawing may follow either, so not read
  if regexp_replace(name, '\mroads?\s+safety', ' ', 'gi') ~* '\mroads?\M' and name ~* '\mdrains?\M' and n_tot + n_ch >= 2 then
    return null;
  end if;
  -- a total and chainages both: they restate each other or the name gives no one length ("Ch.
  -- 0025.00 … L 25.00 m" is 25 m; "Ch 0.00m to 55.00m with … old Drain (L45.00m)" could be 55 m
  -- or 100 m): both are returned
  if n_tot > 0 and n_ch > 0 then
    return case when abs(chs - totals) <= 0.01 * totals then array[totals] else array[chs, totals] end;
  end if;
  return case when n_tot > 0 then array[totals] when n_ch > 0 then array[chs] end;
end $$;

-- The length a scheme's name states (etl.lgcrrp_name_lengths), or null: none, or two that differ.
create or replace function etl.lgcrrp_name_m(name text) returns numeric
language sql immutable parallel safe as $$
  select case when cardinality(a) = 1 then a[1] end from (select etl.lgcrrp_name_lengths(name) as a) x
$$;

-- A drawn length against a length the record gives for the scheme (its name's, its title item's):
-- since the third gate read 0.85 to 1.15 (the readers' standard: within 15%), or, for a length under
-- 40 m, within 5 m and within half of it (a click or two on a small scheme: the stricter of the two
-- metre clauses proposed); null when there is no such length or nothing is drawn.
create or replace function etl.lgcrrp_length_agrees(witness_m numeric, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select case when witness_m > 0 and drawn_m > 0 then
           case when witness_m < 40 then abs(drawn_m - witness_m) <= least(5, 0.5 * witness_m)
                else drawn_m / witness_m between 0.85 and 1.15 end end
$$;

-- A name whose chainages and total differ (etl.lgcrrp_name_lengths gives two lengths) and neither
-- agrees with the drawing (since the third gate read): false, a refusal; else null (one of them may
-- be right: no length witness from the name, and no refusal).
create or replace function etl.lgcrrp_name_split_ok(name text, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select case when cardinality(a) = 2 and drawn_m > 0
               and not coalesce(etl.lgcrrp_length_agrees(a[1], drawn_m) or etl.lgcrrp_length_agrees(a[2], drawn_m), false)
              then false end
    from (select etl.lgcrrp_name_lengths(name) as a) x
$$;

-- The drawn length against the length the name states (etl.lgcrrp_length_agrees).
create or replace function etl.lgcrrp_name_length_ok(name_m numeric, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select etl.lgcrrp_length_agrees(name_m, drawn_m)
$$;

-- A line scheme whose name lists two or more pieces (etl.lgcrrp_name_pieces) is drawn only when
-- the drawing has at least as many separate parts (pieces that touch, within 2 m, are one) and an
-- engineer's photo lies within 100 m of each part (since the second gate read); one piece: true.
create or replace function etl.lgcrrp_pieces_ok(pieces int, n_sep_parts int, photo_per_sep_ok bool) returns bool
language sql immutable parallel safe as $$
  select case when coalesce(pieces, 1) < 2 then true else coalesce(n_sep_parts >= pieces and photo_per_sep_ok, false) end
$$;

-- The lengths the record gives for a line, independent of the drawing (since the third gate read): the
-- name's (etl.lgcrrp_name_m) and, for a scheme of one piece, its title item's (etl.lgcrrp_title_item_m;
-- the item of a scheme of several pieces may be one of them). The stated length is none: the site
-- fills it from the drawing. 'name', 'title', 'both', or null: no witness, and the line is not drawn.
create or replace function etl.lgcrrp_witness(name_m numeric, title_item_m numeric, pieces int) returns text
language sql immutable parallel safe as $$
  select case when name_m > 0 and title_item_m > 0 and coalesce(pieces, 1) = 1 then 'both'
              when name_m > 0 then 'name'
              when title_item_m > 0 and coalesce(pieces, 1) = 1 then 'title' end
$$;

-- Of the witnesses (etl.lgcrrp_witness), the length nearest the drawn one.
create or replace function etl.lgcrrp_witness_m(name_m numeric, title_item_m numeric, pieces int, drawn_m float8) returns numeric
language sql immutable parallel safe as $$
  select case etl.lgcrrp_witness(name_m, title_item_m, pieces)
           when 'both' then case when abs(drawn_m - name_m) <= abs(drawn_m - title_item_m) then name_m else title_item_m end
           when 'name' then name_m when 'title' then title_item_m end
$$;

-- A sibling's length against the scheme's own (since the third gate read): false when a length the
-- package gives for another of its schemes, or an item of the work's own texts gives, lies nearer the
-- drawn length than the scheme's own witness does, and the own witness is more than 5% off (the
-- drawing may be the sibling's: "(c) … 330 m" drawn 350 m, "(d) … 350 m"); null without a witness.
create or replace function etl.lgcrrp_sibling_length_ok(witness_m numeric, sibling_m numeric, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select case when witness_m > 0 and drawn_m > 0 then
           not coalesce(sibling_m > 0 and abs(drawn_m - sibling_m) < abs(drawn_m - witness_m) and abs(drawn_m - witness_m) > 0.05 * witness_m, false) end
$$;

-- A line drawn in more separate parts (pieces that touch, within 2 m, are one) than its name lists
-- pieces (since the third gate read): one named road in six separate bits is no drawing of it.
create or replace function etl.lgcrrp_separate_ok(pieces int, n_sep_parts int) returns bool
language sql immutable parallel safe as $$
  select case when n_sep_parts is not null then n_sep_parts <= coalesce(pieces, 1) end
$$;

-- A scheme's or a text item's own work, the first of road, drain, footpath, culvert, bridge, light
-- its words name ("Construction of RCC Road Side Drain" is a drain), for telling a road's item from
-- its drain's along the same lane; null: none named.
create or replace function etl.lgcrrp_work_word(txt text) returns text
language sql immutable parallel safe as $$
  select (regexp_match(regexp_replace(regexp_replace(lower(coalesce(txt, '')), 'road\s*-?\s*side', 'roadside', 'g'),
                                      'foot\s*-?\s*path', 'footpath', 'g'),
                       '\m(road|drain|footpath|culvert|bridge|light)s?\M'))[1]
$$;

-- A work's text cut into its items at its own item marks ("(a)", "a)", "a. …", "(1)", "1)", "(i)", "1. …"),
-- for the item that names a scheme; a text without marks is one item. A ward number before a
-- bracket ("(Ward 6)" broken across a line) is no mark.
create or replace function etl.lgcrrp_title_items(txt text) returns text[]
language sql immutable parallel safe as $$
  select array(select btrim(x) from regexp_split_to_table(
           -- "(Ward 6)" broken across a line is no item mark "6)" (since the third read)
           regexp_replace(regexp_replace(coalesce(txt, ''), '(\mward\s*(?:no\.?)?\s*[-:]?\s*\d{1,2})\)', '\1 )', 'gi'),
                          '(\(\s*(?:[a-h]|\d{1,2}|i{1,3}|iv|vi{0,3}|ix|x)\s*\)|(?:^|(?<=[\s,;.]))(?:[a-h]|\d{1,2}|i{1,3}|iv|vi{0,3}|ix|x)\)|(?:^|(?<=[\s,;.]))\d{1,2}\.(?=\s*[a-z])|(?:^|(?<=[\s,;]))[a-h]\.(?=\s))',
                          E'\x01\\1', 'gi'), E'\x01') x
          where btrim(x) <> '')
$$;

-- The length a work's own text (with its dashes, as e-GP keeps them) states for one item, in metres,
-- or null when it cannot be read: chainage ranges ("Ch 0+00-1+550 m" is 1,550 m, "(Ch.00-203m)",
-- "Ch:0+000-0+090m", "Ch:- 00+00 to 0+283 km", "Ch (00+00 to 00+370)Km", "(Ch.0.00m-220.00m)",
-- "Ch:+ 0.00m to +55.00m"; "0+370" is km + m; several are added), links ("Link-60.0m", "Link 17m")
-- and stated lengths ("Road Length = 785m", "Total Drain Length = 107.00m", "(length 1.90Km)",
-- "L=120m", "(93m)", "(71mX0.452m)"). Ranges and stated lengths both: they restate each other
-- (within 1%) or nothing is read. Not read either: a road and a drain with two lengths or more, a
-- range that goes on with "+" ("0.00-560.00+10.00+…", "ch00-430.0m+330.0m"), a range in
-- kilometres without "+", an item with any other metre figure or chainage left over ("Ch 320.m";
-- a width "W-3.0m" or a dimension "X0.45m" aside: a form not read is a length not counted), and an
-- item that names links or branches with fewer ranges than the road and its links ("… & Link-01,
-- H/O A to H/O B, Ch. 0.0-80.0m": whose 80 m?).
create or replace function etl.lgcrrp_text_m(txt text) returns numeric
language plpgsql immutable parallel safe as $$
declare m text[]; x numeric; y numeric; chs numeric := 0; n_ch int := 0; tot numeric := 0; n_tot int := 0; rest text;
  numt constant text := '(\d{1,4}(?:\s*\+\s*\d{1,4})?(?:\.\d{1,3})?)';
  rng constant text := '\mch(?:ainage)?\s*[.:=]?[\s-]*\(?\s*\+?\s*(\d{1,4}(?:\s*\+\s*\d{1,4})?(?:\.\d{1,3})?)\s*m?\s*(?:-|=|to|upto)\s*(?:ch\s*[.:]?\s*)?\+?\s*(\d{1,4}(?:\s*\+\s*\d{1,4})?(?:\.\d{1,3})?)\s*m?(\s*\+|\s*km)?';
  lnk constant text := '\mlink\s*[-:=]?\s*(\d{1,4}(?:\.\d{1,2})?)\s*m\M';
  len constant text := '(?:\mlength\s*[=:-]?\s*|\mL\s*[=:]\s*|\(\s*)(\d{1,4}(?:\.\d{1,3})?)\s*(km|m)(?:\M|(?=x))';
begin
  if nullif(btrim(txt), '') is null then return null; end if;
  for m in select regexp_matches(txt, rng, 'gi') loop
    if m[3] is not null and (m[3] ~ '\+' or m[2] !~ '\+') then return null; end if;
    x := case when m[1] ~ '\+' then split_part(m[1], '+', 1)::numeric * 1000 + split_part(m[1], '+', 2)::numeric else m[1]::numeric end;
    y := case when m[2] ~ '\+' then split_part(m[2], '+', 1)::numeric * 1000 + split_part(m[2], '+', 2)::numeric else m[2]::numeric end;
    if y - x < 10 then return null; end if;
    chs := chs + (y - x); n_ch := n_ch + 1;
  end loop;
  for m in select regexp_matches(txt, lnk, 'gi') loop
    chs := chs + m[1]::numeric; n_ch := n_ch + 1;
  end loop;
  for m in select regexp_matches(txt, len, 'gi') loop
    tot := tot + m[1]::numeric * case when lower(m[2]) = 'km' then 1000 else 1 end; n_tot := n_tot + 1;
  end loop;
  rest := regexp_replace(regexp_replace(regexp_replace(txt, rng, ' ', 'gi'), lnk, ' ', 'gi'), len, ' ', 'gi');
  if rest ~* '(?<![wx×./0-9-])\+?\d+(?:\.\d*)?\s*(?:m|mtr|meters?|metres?|km)\M' or rest ~* '\mch[.:\s-]*\(?\s*\d' then return null; end if;
  -- a link or branch named, but fewer lengths than the road and its links: whose length is it?
  if n_tot = 0 and n_ch < 1 + (select count(*) from regexp_matches(txt, '\m(?:link|branch)', 'gi')) then return null; end if;
  if regexp_replace(txt, '\mroads?\s+safety', ' ', 'gi') ~* '\mroads?\M' and txt ~* '\mdrains?\M' and n_ch + n_tot >= 2 then return null; end if;
  if n_ch > 0 and n_tot > 0 then return case when abs(chs - tot) <= 0.01 * tot then tot end; end if;
  return case when n_ch > 0 then chs when n_tot > 0 then tot end;
end $$;

-- The length the work's own text states for the item that names the scheme: the items
-- (etl.lgcrrp_title_items) of its complete texts, from texts with two items or more (or any text
-- when the package has one scheme); the item holding most of the scheme's distinctive words (two at
-- least and half of them, and two more than any other item), and the length that item states
-- (etl.lgcrrp_text_m). Only when that is unambiguous: every item tied for most must state the same
-- length (within 1%, a title and its description repeat each other); else null, and no refusal
-- follows. Since the third read, only the items of the scheme's own work (etl.lgcrrp_work_word: a
-- drain's items, not the road's along the same lane, which name the same places) and those that
-- name no work are weighed.
create or replace function etl.lgcrrp_title_item_m(words text[], texts text[], one_scheme bool, kind text) returns numeric
language plpgsql immutable parallel safe as $$
declare r numeric;
begin
  if coalesce(cardinality(words), 0) < 2 then return null; end if;
  with it as (
    select i.item from unnest(texts) t(txt)
     cross join lateral (select etl.lgcrrp_title_items(t.txt) as items) x
     cross join lateral unnest(x.items) i(item)
     where (cardinality(x.items) >= 2 or one_scheme)
       and (kind is null or coalesce(etl.lgcrrp_work_word(i.item), kind) = kind)
  ), sc as (select etl.lgcrrp_words_found(words, item) as hits, etl.lgcrrp_text_m(item) as m from it),
  top as (select * from sc where hits = (select max(hits) from sc))
  select case when (select max(hits) from sc) >= greatest(2, ceil(cardinality(words) / 2.0))
               and not exists (select 1 from sc where hits < (select max(hits) from sc) and hits > (select max(hits) from sc) - 2)
               and not exists (select 1 from top where m is null)
               and (select max(m) from top) <= 1.01 * (select min(m) from top)
              then (select min(m) from top) end
    into r;
  return r;
end $$;

-- The drawn length against the length the work's own title item states for the scheme
-- (etl.lgcrrp_title_item_m), as etl.lgcrrp_length_agrees; only for a scheme of one piece (a scheme
-- of several pieces spans several title items); null when the item states none.
create or replace function etl.lgcrrp_title_length_ok(pieces int, title_item_m numeric, drawn_m float8) returns bool
language sql immutable parallel safe as $$
  select case when coalesce(pieces, 1) = 1 then etl.lgcrrp_name_length_ok(title_item_m, drawn_m) end
$$;

-- The distinctive words of a scheme's name, for the test that the work's own title names it: words
-- of four letters or more, without the generic words of works, places and units below and without
-- the words of the town's and district's names.
create or replace function etl.lgcrrp_name_words(name text, town text) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct w order by w), '{}')
    from regexp_split_to_table(lower(coalesce(name, '')), '[^a-z]+') w
   where length(w) >= 4
     and w <> all (array[
       'construction', 'constraction', 'constrution', 'construct', 'reconstruction', 'rehabilitation', 'improvement',
       'upgrading', 'upgradation', 'repair', 'repairing', 'renovation', 'maintenance', 'development', 'extension',
       'widening', 'raising', 'road', 'roads', 'drain', 'drains', 'footpath', 'walkway', 'culvert', 'culverts', 'bridge',
       'pipe', 'line', 'water', 'supply', 'distribution', 'street', 'light', 'lights', 'market', 'toilet', 'public',
       'under', 'from', 'with', 'starting', 'start', 'ending', 'near', 'beside', 'infront', 'front', 'house', 'home',
       'bari', 'para', 'mohalla', 'more', 'dokan', 'ward', 'word', 'wardno', 'pourashava', 'paurashava', 'pourosova',
       'pourasava', 'poura', 'municipality', 'city', 'corporation', 'district', 'upazila', 'dist', 'package', 'year',
       'lgcrrp', 'phase', 'part', 'link', 'main', 'existing', 'area', 'side', 'place', 'different', 'various',
       'chainage', 'meter', 'metre', 'length', 'total', 'effective', 'brick', 'block', 'uniblock', 'carpeting', 'dense',
       'bituminous', 'surface', 'into', 'upto', 'including', 'other', 'works', 'work', 'school', 'mosque', 'masjid',
       'office', 'bazar', 'bazaar', 'college', 'madrasha', 'madrasa'])
     and w not in (select x from regexp_split_to_table(lower(coalesce(town, '')), '[^a-z]+') x)
$$;

-- How many of those words a work's text holds: the same word, one letter apart for five letters or
-- more (the site and e-GP spell names their own ways), or, for five letters or more, inside the text
-- with its spaces and marks taken out (e-GP writes "TestgramMosjid", "By-pass", "Dist- Testzila"
-- where the site writes "Testgram Mosjid", "Bypass", "DistTestzila").
create or replace function etl.lgcrrp_words_found(words text[], txt text) returns int
language sql immutable parallel safe as $$
  select count(*)::int from unnest(words) w
   where exists (select 1 from regexp_split_to_table(lower(coalesce(txt, '')), '[^a-z]+') x
                  where length(x) >= 4 and (x = w or (length(w) >= 5 and public.levenshtein(x, w) <= 1)))
      or (length(w) >= 5 and strpos(regexp_replace(lower(coalesce(txt, '')), '[^a-z]+', '', 'g'), w) > 0)
$$;

-- The scheme is not in the work's title: the name has three or more distinctive words and the work's
-- texts hold none of them, while the work has a complete text that lists items (`text_complete`,
-- etl.lgcrrp_text_lists_items: a title or description not cut at e-GP's limits, titles 500
-- letters and descriptions 2,000, naming its items; a general title, "roads and drains under X
-- Pourashava", or one that counts unnamed items, "14 Nos RCC road", refuses nothing).
create or replace function etl.lgcrrp_text_lists_items(complete_txt text, town text) returns bool
language sql immutable parallel safe as $$
  select coalesce(cardinality(etl.lgcrrp_name_words(complete_txt, town)) >= 3
                  and complete_txt !~* '\m\d+\s*\)?\s*nos?\M\.?', false)
$$;
create or replace function etl.lgcrrp_not_in_title(n_words int, n_found int, text_complete bool) returns bool
language sql immutable parallel safe as $$
  select coalesce(n_words >= 3 and n_found = 0 and text_complete, false)
$$;

-- The scheme's name as the "how we know" line may give it, or null: a name holding a number of the
-- shape of a coordinate (two digits, a point, four or more: the site's chainages lose their dash,
-- "Ch 00.0019.50m") would trip the nightly check that no such text holds one, and a name the
-- warehouse cut a phone number out of ("[removed]") reads badly. The line then names the package only.
create or replace function etl.lgcrrp_name_shown(name text) returns text
language sql immutable parallel safe as $$
  select case when name ~ '\d{2}\.\d{4,}' or name ilike '%[removed]%' then null else nullif(btrim(name), '') end
$$;

-- ------------------------------------------------------------------------------------------
-- Rooppur Nuclear Power Plant and its housing, Green City, stand in Ishwardi upazila. The only place
-- of that spelling among the names is Ruppur union of Bera, another upazila of the district, so the sharpening
-- of step 35 read "Rooppur NPP, Ishwardi, Pabna" as that union (card PM1, 25 Dec 2026). True when a
-- text (the location typed, title, project and office of one record) names the plant: "RNPP", or
-- Rooppur in any spelling together with nuclear / atomic power, NPP or Green City. False when the text
-- is about the union after all: it says "Ruppur Union" / "Ruppur UP" / "Union: Ruppur", or names Bera.
-- (In Bangla বেড়া is also a fence: it is Bera only before উপজেলা or পাবনা.)
create or replace function etl.names_rooppur_plant(t text) returns bool
language sql immutable parallel safe as $$
  select coalesce(
    (x ~ '\mrnpp\M'
     or (x ~ ('\m' || n || '\M|' || b)
         and x ~ ('\mnpp\M|\mn[eu]+cl[ea]+r\s+power|\matomic\s+power|\mgreen\s*city\M'
                  || '|(পারমা[ণন]বিক|পরমা[ণন]ু)\s*বিদ্যু|গ্র[িী]ন\s*সিটি')))
    and x !~ ('\m' || n || '\s*[-(]?\s*(union|u[./]?\s?p)\M(?!\s*to\M)|\munion\s*[-:]*\s*' || n || '\M')
    -- (bn_fold: one spelling of য় and ড় in the text and in the patterns)
    and x !~ etl.bn_fold(b || '\s*(ইউনিয়ন|ইউপি)|ইউনিয়ন\s*[-:ঃ]*\s*' || b)
    and x !~ etl.bn_fold('\mbera\M|বেড়া\s*(উপজেলা|,?\s*পাবনা)'), false)
    from (select etl.bn_fold(lower(t)) as x, 'r(oo|ou|u|o)?p+\s?(oo|ou|u|o)+r'::text as n, 'র[ূু]প\s?পুর'::text as b) q
$$;

-- ------------------------------------------------------------------------------------------
-- The district of an office that serves several districts is not the work's district (card PM2, 25 Dec
-- 2026). A Roads and Highways zone or circle lets works in every district of its area and its titles
-- name the road division that does the work ("under Natore Road Division"); step 40 reads that.
--
-- What area an office serves, read from its name and its organisation: 'zone', 'circle',
-- 'railway_division', 'railway_region' (several districts); 'city_zone', 'division', 'district',
-- 'upazila' (one district or less); 'project', 'railway_other', 'other' (not known from the name).
create or replace function etl.office_area_kind(name text, organization text) returns text
language sql immutable parallel safe as $$
  select case
    when o ~ '\mrailways?\M' then
      case when n ~ 'divisional' then 'railway_division'
           when n ~ '\mchief\M|\meast(ern)?\M|\mwest(ern)?\M' then 'railway_region' else 'railway_other' end
    when n ~ '\mupa?zil+a\M' and n !~ '\mprojects?\M(?!\s+implementation\s+offic)' then 'upazila'
    when n ~ '\mprojects?\M' then 'project'
    -- a city's or an industrial area's own zones lie inside one city; the Education Engineering
    -- Department calls its district offices zones
    when n ~ '\m(zone|circle)\M' and o ~ '(water supply|city corporation|revenue|dhaka power|housing auth|export processing|economic zone)' then 'city_zone'
    when n ~ '\mzone\M' and o ~ 'education engineering' then 'district'
    when n ~ '\mcircle\M' then 'circle'
    when n ~ '\mzone\M' then 'zone'
    when n ~ '\mdivision\M' and o !~ '\mdivision\M' then 'division'
    when n ~ 'executive engineer.*\m(lged|eed|dphe|hed)\M|\mdistrict\M|\mzil+a\M|deputy commissioner|civil surgeon' then 'district'
    else 'other' end
    from (select lower(coalesce(name, '')) as n, lower(coalesce(organization, '')) as o) q
$$;

-- The districts a title gives by its road division (or public works division): "Natore Road
-- Division", "Road Division Naogaon & Natore", "RHD Division, Bogra". district_names are the known
-- spellings of districts, each as public.dm_norm writes it; the names found are returned as given
-- there. Bangla: "নাটোর সড়ক বিভাগ", "সড়ক বিভাগ, নাটোর". "Dohazari Road Division" is the
-- one road division not named after its district, Chattogram. "Road Sub-Division X" is not read: a sub-division is a part of a district, often an upazila.
create or replace function etl.named_office_divisions(t text, district_names text[]) returns text[]
language plpgsql immutable parallel safe as $$
declare
  parts text[] := regexp_split_to_array(etl.bn_fold(regexp_replace(coalesce(t, ''), '\mdohazari\M', 'Chattogram', 'gi')), '\m(?:roads?(?:\s*(?:&|and)\s*highways?)?|rhd|r\s*&\s*h|pwd|sarak)[\s-]*divi[a-z]*ns?\M(?:[\s-]*(?:no\.?\s*)?[0-9]\M)?'
                                              || '|' || etl.bn_fold('সড়ক\s*(?:ও\s*জনপথ\s*)?বিভাগ(?:ের|ে)?(?![ঀ-৿])'), 'i');
  w text[]; n int; len int; found text[] := '{}'; hit bool; anded bool; joined bool;
begin
  for i in 1 .. cardinality(parts) - 1 loop
    -- the words right before: "Natore", "Cox's Bazar", "Chattogram South". After a comma or a
    -- full stop they belong to something else ("at Gazipur, Road Division Manikganj"). Names joined
    -- to it count too: "Noakhali & Feni", "Pabna, Natore and Bogra" (a comma only once an "and" or "&"
    -- was read), each a known name, and not the end of a road's name ("Alpha-Noakhali & Feni")
    hit := false; anded := false;
    w := regexp_split_to_array(btrim(regexp_replace(regexp_replace(right(parts[i], 90),
           '[^[:alpha:]ঀ-৿''’\s&,-]+', ' | ', 'g'), '\s*([&,-])\s*', ' \1 ', 'g')), '\s+');
    n := cardinality(w);
    while w[n] = '-' loop n := n - 1; end loop;
    if w[n] ~* '^(north|south|east|west)$' then n := n - 1; end if;
    loop
      exit when n < 1 or w[n] !~ '^[[:alpha:]ঀ-৿''’]+$';
      if w[n - 1] ~ '^[[:alpha:]ঀ-৿''’]+$' and public.dm_norm(w[n - 1] || ' ' || w[n]) = any (district_names) then len := 2;
      elsif public.dm_norm(w[n]) = any (district_names) then len := 1;
      else exit; end if;
      exit when hit and w[n - len] = '-';
      found := found || public.dm_norm(array_to_string(w[n - len + 1:n], ' ')); hit := true;
      n := n - len;
      if w[n] ~* '^(&|and|ও|এবং)$' then anded := true; n := n - 1;
        if w[n] = ',' then n := n - 1; end if;
      elsif anded and w[n] = ',' then n := n - 1;
      else exit; end if;
    end loop;
    -- "Gazipur Road Division, Dhaka": what follows a division named before the word is its address
    continue when hit;
    -- the words right after, and the names joined to the first by "and", "&" or a comma
    w := regexp_split_to_array(btrim(regexp_replace(regexp_replace(left(parts[i + 1], 90), '^[\s,:(-]+', ''), '\s*[,&]\s*', ' & ', 'g')), '[^[:alpha:]ঀ-৿''’&]+');
    n := 1; joined := true;
    while joined and n <= cardinality(w) loop
      if public.dm_norm(w[n]) = any (district_names) then found := found || public.dm_norm(w[n]); n := n + 1;
      -- ("সড়ক বিভাগ ফেনীর": the name with its ending)
      elsif public.dm_norm(regexp_replace(w[n], '(ের|র)$', '')) = any (district_names) then
        found := found || public.dm_norm(regexp_replace(w[n], '(ের|র)$', '')); n := n + 1;
      elsif public.dm_norm(w[n] || ' ' || w[n + 1]) = any (district_names) then found := found || public.dm_norm(w[n] || ' ' || w[n + 1]); n := n + 2;
      else exit; end if;
      joined := coalesce(w[n] ~* '^(&|and|ও|এবং)$', false);
      while w[n] ~* '^(&|and|ও|এবং)$' loop n := n + 1; end loop;
    end loop;
  end loop;
  return (select array_agg(distinct x order by x) from unnest(found) x);
end $$;

-- A place the text names only as a part of a road's name ("A-B-C Road", etl.strip_road_names) or in a
-- quoted project name: true when one of the place's names (dm_norm spellings) is in the text and none
-- is left once those are taken out.
create or replace function etl.only_in_road_name(t text, place_names text[]) returns bool
language sql immutable parallel safe as $$
  select coalesce(exists (select 1 from unnest(place_names) n where a like '% ' || n || ' %')
              and not exists (select 1 from unnest(place_names) n where b like '% ' || n || ' %'), false)
    from (select ' ' || public.dm_norm(t) || ' ' as a, ' ' || public.dm_norm(etl.strip_road_names(t)) || ' ' as b) q
$$;

-- ------------------------------------------------------------------------------------------
-- Fingerprint of the rules: every function in schema etl. The build stores it in
-- pub.build_info; the hourly update (tenders.sh) runs only while the rules in etl are the ones
-- the live pub was built with, so a nightly build that installed new rules and then failed never
-- leaves new rules working on the old pub.
create or replace function etl.rules_md5() returns text language sql stable as $$
  select md5(string_agg(pg_get_functiondef(p.oid), E'\n' order by p.proname, pg_get_function_identity_arguments(p.oid)))
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'etl' and p.prokind = 'f'
$$;
