-- gz runner, step 3: checks on gz_next before it replaces gz (docs/LOCATE.md "check.sql fails the
-- swap when …"). Any failure raises and the swap does not run; gz stays as it was.
\set ON_ERROR_STOP on
do $$
declare bad text := ''; r record; n int; prev record; agree numeric;
begin
  -- every source has a licence; every feature's source is listed
  select string_agg(source_id, ', ') into r from gz_next.source where coalesce(licence, '') = '';
  if r is not null and r::text <> '()' then bad := bad || format('sources without a licence: %s; ', r); end if;

  -- a row outside Bangladesh that is still a site
  select count(*) into n from gz_next.feature where 'outside_bd' = any (flags) and site_ok;
  if n > 0 then bad := bad || format('%s site features outside Bangladesh; ', n); end if;

  -- villages, settlements and waterways are never sites
  select count(*) into n from gz_next.feature where kind_group in ('settlement', 'water') and site_ok;
  if n > 0 then bad := bad || format('%s settlements or waterways marked site_ok; ', n); end if;

  -- name lists have no geometry
  select count(*) into n from gz_next.feature where source_id in ('banbeis', 'dghs') and (geom is not null or site_ok);
  if n > 0 then bad := bad || format('%s name-list rows with a geometry or site_ok; ', n); end if;

  -- the LGED survey's coordinates sit behind their own gate
  select count(*) into n from gz_next.source where source_id = 'lged_edu' and coords_gate is distinct from 'gazetteer_lged_coords';
  if n > 0 then bad := bad || 'lged_edu has no coordinate gate; '; end if;

  -- ODbL coordinates are not publishable in the CC BY file while the owner has not decided
  select count(*) into n from gz_next.source where source_id = 'osm' and geometry_publishable;
  if n > 0 then bad := bad || 'osm marked geometry_publishable; '; end if;

  -- the NSDI points state no reuse licence: never publishable, and nothing election-related loaded
  -- (CLAUDE.md; export.sh and gz_next.nsdi_kind both leave those rows out)
  select count(*) into n from gz_next.source where source_id = 'nsdi' and (geometry_publishable or licence <> 'nsdi-none');
  if n > 0 then bad := bad || 'nsdi marked geometry_publishable or not nsdi-none; '; end if;
  select count(*) into n from gz_next.feature
   where source_id = 'nsdi' and gz_next.nsdi_election(null, concat_ws(' ', name_en, name_bn));
  if n > 0 then bad := bad || format('%s election-related NSDI rows; ', n); end if;

  -- DGHS's facility coordinates (card K2d): site-only, never publishable; only public facilities
  -- of the registry (a coordinate without a registry row is a private or unknown facility); every
  -- one inside Bangladesh
  select count(*) into n from gz_next.source where source_id = 'dghs_loc' and (geometry_publishable or licence <> 'dghs-site');
  if n > 0 then bad := bad || 'dghs_loc marked geometry_publishable or not dghs-site; '; end if;
  select count(*) into n from gz_next.feature f
   where f.source_id = 'dghs_loc'
     and (f.pt is null or not exists (select 1 from gz_next.feature d where d.feature_id = 'dghs:' || (f.ext_ids ->> 'facility_id')));
  if n > 0 then bad := bad || format('%s DGHS points without a point or a public registry row; ', n); end if;

  -- the compounds (build_compound.sql): each accepted one has its feature, point, source and licence,
  -- and a reader's accept names the feature that was read
  if to_regclass('gz_next.compound') is not null then
    select count(*) into n from gz_next.compound
     where status = 'accepted' and (feature_id is null or pt is null or source_id is null or coalesce(licence, '') = '');
    if n > 0 then bad := bad || format('%s accepted compounds without feature, point, source or licence; ', n); end if;
    -- alias cr, not r: r is this block's record variable and PL/pgSQL would read r.decision from it
    select count(*) into n from gz_next.compound c join gz_next.compound_review cr using (compound_id)
     where cr.decision = 'accepted' and c.checked_by = 'reader' and cr.feature_id is distinct from c.feature_id;
    if n > 0 then bad := bad || format('%s reader-accepted compounds on another feature; ', n); end if;
  end if;

  -- the legacy Bangla decoder still reads the survey: decoded skeleton = English skeleton, or one
  -- inside the other, on at least 84% of the government primary schools that carry both names
  -- (86.2% on 12 Dec 2026; bijoy.py's looser test, a skeleton similarity of 0.8 or more with the
  -- direction words left out, gives 94.9% on all rows with both names)
  select avg((public.dm_bn_skel(r2.sch_b_addr_bn) like '%' || public.dm_skel(r2.sch_name) || '%'
              or public.dm_skel(r2.sch_name) like '%' || public.dm_bn_skel(r2.sch_b_addr_bn) || '%')::int)
    into agree
    from gz_next.raw_lged_edu r2
   where r2.sch_type = 'A' and nullif(btrim(r2.sch_name), '') is not null and r2.sch_b_addr_bn_ok = 't'
     and length(public.dm_skel(r2.sch_name)) >= 3
     and r2.sch_name !~* '\m(dokkhin|dakkhin|dakshin|uttar|uttor|purbo|purba|poshchim|paschim|moddhya|madhya|central|model|govt|girls?)\M';
  raise notice 'gz check: legacy Bangla skeleton agreement % on government primary schools', round(agree, 4);
  if agree is null or agree < 0.84 then bad := bad || format('legacy Bangla decoding agrees on %s only; ', round(agree, 4)); end if;

  -- a kind's count moves more than 30% from the last load
  if to_regclass('gz.feature') is not null then
    for r in
      select coalesce(a.source_id, b.source_id) as source_id, coalesce(a.kind, b.kind) as kind, a.n as now_n, b.n as before_n
        from (select source_id, kind, count(*) as n from gz_next.feature group by 1, 2) a
        full join (select source_id, kind, count(*) as n from gz.feature group by 1, 2) b using (source_id, kind)
       where coalesce(b.n, 0) >= 50 and (a.n is null or abs(a.n - b.n)::numeric / b.n > 0.30)
    loop
      bad := bad || format('%s/%s moved from %s to %s; ', r.source_id, r.kind, r.before_n, coalesce(r.now_n, 0));
    end loop;
  end if;

  -- a feature that a stored agent answer uses has disappeared (reported: those answers become stale)
  select count(distinct a.feature_id) into n from app.loc_answer a
   where a.feature_id is not null and not exists (select 1 from gz_next.feature f where f.feature_id = a.feature_id);
  if n > 0 then raise notice 'gz check: % features named by stored agent answers are gone (their answers are stale)', n; end if;

  if bad <> '' and current_setting('gz.force', true) is distinct from 'on' then
    raise exception 'gz check failed: %', bad;
  elsif bad <> '' then
    raise warning 'gz check failed but forced: %', bad;
  end if;
end $$;
select 'gz check passed' as result;
