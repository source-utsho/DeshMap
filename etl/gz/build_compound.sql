-- gz runner, step 2b: the government compounds (docs/LOCATE.md "Method 10 — compounds"): one row
-- per compound a title can name (a district's DC office, judge court, jail, circuit house, police
-- lines and district hospital; an upazila's health complex and parishad; a medical college; a
-- named Dhaka compound of compound_named.tsv), with the one OpenStreetMap feature that fits it.
--   fits       the feature's name makes it the kind (etl.compound_feature_kind) and nothing else
--              is left in it but generic words and the names of the places it lies in
--              (etl.compound_rest); a medical college's own name is the words before "medical
--              college"; a named compound's feature matches its feature_re in its district
--   unique     the fitting features of a kind in the district (upazila; for a medical college,
--              the district and the name) form one cluster: members within about 300 m of each
--              other are one place (an outline and its point, two mappers' copies). Two clusters:
--              the compound is listed as rejected ("ambiguous") and places nothing
--   geometry   the cluster's largest outline, else its point; pt is the feature's own point
--              (on the outline; for an outline over gz's 5 ha site limit, up to 1 km2, a point on
--              its surface). Never a settlement or an admin area (only site_ok features)
--   reader     compound_review.tsv: a reader's accept or reject, with the reason; an accept
--              holds only while the reviewed feature is the one chosen (else checked_by='rule')
-- Variables: fsrc (the schema holding feature and source; gz_next in the runner), out (where
-- compound goes; gz_next), pubs (the live places, pub). out.compound_named and
-- out.compound_review are loaded from the two .tsv files before this runs (run.sh).
\set ON_ERROR_STOP on
\if :{?fsrc}
\else
\set fsrc gz_next
\endif
\if :{?out}
\else
\set out gz_next
\endif
-- a compound's outline may be larger than gz's 5 ha site limit (a jail, a secretariat, a medical
-- college campus): up to max_area m2 (1 km2) it is kept, with a point on its surface for the pin
\if :{?max_area}
\else
\set max_area 1000000
\endif
\if :{?pubs}
\else
\set pubs pub
\endif

drop table if exists :out.compound;

-- the words of each place's names (district, upazila, pourashava, city corporation)
create temp table c_place_words as
select place_id, array_agg(distinct w) as words
  from (select a.place_id, w from :pubs.place_alias a, unnest(regexp_split_to_array(public.dm_norm(etl.bn_fold(a.alias)), ' ')) w
         where a.tier in ('district', 'upazila', 'pourashava', 'city_corporation')
        union
        select p.place_id, w from :pubs.place p, unnest(regexp_split_to_array(public.dm_norm(p.name_en) || ' ' || public.dm_norm(etl.bn_fold(p.name_bn)), ' ')) w
         where p.tier in ('district', 'upazila', 'pourashava', 'city_corporation')) x
 where w <> '' and w <> all (etl.compound_generic_words())
 group by place_id;

-- the candidate features: OpenStreetMap sites whose name makes them a compound kind
create temp table c_feat as
select f.feature_id, f.source_id, f.kind as feature_kind, f.geom, coalesce(f.pt, st_pointonsurface(f.geom)) as pt,
       coalesce(f.name_en, f.name_bn, f.names[1]) as name, f.name_en, f.name_bn,
       coalesce(etl.compound_feature_kind(f.name_en, f.kind), etl.compound_feature_kind(f.name_bn, f.kind)) as kind
  from :fsrc.feature f
 where f.site_ok and f.geom is not null and f.source_id = 'osm'
   and (f.pt is not null or (geometrytype(f.geom) in ('POLYGON', 'MULTIPOLYGON') and st_area(f.geom::geography) <= :max_area))
   and f.kind in ('govt_office', 'courthouse', 'prison', 'hospital', 'police_station', 'uhc', 'upazila_complex', 'medical_college', 'townhall');
delete from c_feat where kind is null;

-- where each lies (from the outlines, not the feature's own claim: some have none)
alter table c_feat add column district_id text, add column upazila_id text, add column town_ids text[],
                   add column place_words text[], add column rest text[], add column core_norm text, add column fits bool;
update c_feat c set district_id = (select p.place_id from :pubs.place p where p.tier = 'district' and st_intersects(p.geom, c.pt) limit 1),
                    upazila_id = (select p.place_id from :pubs.place p where p.tier = 'upazila' and st_intersects(p.geom, c.pt) limit 1),
                    town_ids = array(select p.place_id from :pubs.place p where p.tier in ('pourashava', 'city_corporation') and st_intersects(p.geom, c.pt));
-- a per-district compound's name may carry only the district's own names (and its sadar upazila's
-- or city corporation's): "Kaliakair General Hospital" is an upazila's hospital, not the district's
update c_feat c set place_words = coalesce((select array_agg(distinct w) from c_place_words pw, unnest(pw.words) w
                                             where pw.place_id = any (array[c.district_id, c.upazila_id] || c.town_ids)
                                               and (c.kind in ('uhc', 'upazila_parishad') or pw.place_id = c.district_id
                                                    or pw.place_id like 'CC-%'
                                                    or exists (select 1 from :pubs.place u, :pubs.place d
                                                                where u.place_id = pw.place_id and d.place_id = c.district_id
                                                                  and u.tier = 'upazila'
                                                                  and (u.name_en ~* 'sadar' or public.dm_norm(u.name_en) = public.dm_norm(d.name_en))))), '{}');
update c_feat set rest = etl.compound_rest(name);
-- a medical college: its name is what stands before "medical college"; nothing but generic words after it
update c_feat set core_norm = public.dm_norm(regexp_replace(substring(lower(etl.bn_fold(split_part(name, ',', 1))) from '^(.*?)\s*(medical college|মেডিকেল কলেজ)'), '\([^)]*\)', ' ', 'g'))
 where kind = 'medical_college';
update c_feat set fits = case
    when kind = 'medical_college' then coalesce(core_norm, '') <> ''
         and cardinality(etl.compound_rest(substring(lower(split_part(name, ',', 1)) from '(?:medical college|মেডিকেল কলেজ)(.*)$'))) = 0
    else district_id is not null and not exists (select 1 from unnest(rest) w where w <> all (place_words)) end;

create temp table c_unit as
select c.*,
       case when kind in ('uhc', 'upazila_parishad') then upazila_id
            when kind = 'medical_college' then district_id || ':' || core_norm
            else district_id end as area_key
  from c_feat c where fits and district_id is not null and (kind not in ('uhc', 'upazila_parishad') or upazila_id is not null);

-- the named compounds (compound_named.tsv): a feature matching feature_re in the stated district
insert into c_unit (feature_id, source_id, feature_kind, geom, pt, name, name_en, name_bn, kind, district_id, upazila_id, fits, area_key)
select f.feature_id, f.source_id, f.kind, f.geom, coalesce(f.pt, st_pointonsurface(f.geom)), coalesce(f.name_en, f.name_bn, f.names[1]), f.name_en, f.name_bn,
       'named', n.district_id,
       (select p.place_id from :pubs.place p where p.tier = 'upazila' and st_intersects(p.geom, coalesce(f.pt, st_pointonsurface(f.geom))) limit 1), true, 'named:' || n.key
  from :out.compound_named n
  join :fsrc.feature f on f.site_ok and f.geom is not null and f.source_id = 'osm'
                      and (f.pt is not null or (geometrytype(f.geom) in ('POLYGON', 'MULTIPOLYGON') and st_area(f.geom::geography) <= :max_area))
                      and lower(coalesce(f.name_en, f.names[1], '')) ~ n.feature_re
 where exists (select 1 from :pubs.place p where p.place_id = n.district_id and st_intersects(p.geom, coalesce(f.pt, st_pointonsurface(f.geom))));

-- one cluster per compound: members within about 300 m are one place
create temp table c_clu as
select u.*, st_clusterdbscan(u.geom, eps := 0.003, minpoints := 1) over (partition by u.kind, u.area_key) as clu
  from c_unit u;

create temp table c_pick as
select distinct on (kind, area_key) kind, area_key, clu, feature_id, name, name_en, name_bn, geom, pt, district_id, upazila_id, core_norm
  from c_clu
 order by kind, area_key, clu, (st_geometrytype(geom) like '%Polygon') desc, st_area(geom) desc, feature_id;

create table :out.compound as
select case when p.kind = 'named' then 'cmp:' || substr(p.area_key, 7)
            when p.kind = 'medical_college' then 'cmp:medical_college:' || p.district_id || ':' || replace(p.core_norm, ' ', '_')
            else 'cmp:' || p.kind || ':' || p.area_key end as compound_id,
       p.kind, 'compound'::text as kind_group,
       coalesce(case when p.kind = 'named' then n.name_en end, split_part(p.name_en, ',', 1), split_part(p.name, ',', 1)) as name_en,
       coalesce(case when p.kind = 'named' then n.name_bn end, p.name_bn) as name_bn,
       p.district_id, case when p.kind in ('uhc', 'upazila_parishad') then p.area_key else p.upazila_id end as upazila_id,
       p.feature_id, k.n_features, k.n_clusters, p.geom, p.pt, 'osm'::text as source_id,
       (select licence from :fsrc.source s where s.source_id = 'osm') as licence,
       p.core_norm, n.title_re,
       coalesce((select array_agg(distinct w) from c_place_words pw, unnest(pw.words) w
                  where pw.place_id = any (array[p.district_id, case when p.kind in ('uhc', 'upazila_parishad') then p.area_key else p.upazila_id end]
                                           || array(select t.place_id from :pubs.place t where t.tier in ('pourashava', 'city_corporation') and st_intersects(t.geom, p.pt)))), '{}') as place_words,
       case when k.n_clusters = 1 then 'accepted' else 'rejected' end as status,
       'rule'::text as checked_by,
       case when k.n_clusters = 1 then format('one fitting feature (%s mapped, one place)', k.n_features)
            else format('ambiguous: %s fitting places', k.n_clusters) end as reason
  from c_pick p
  join (select kind, area_key, count(*) as n_features, count(distinct clu) as n_clusters from c_clu group by 1, 2) k using (kind, area_key)
  left join :out.compound_named n on p.kind = 'named' and n.key = substr(p.area_key, 7);

-- the reader's decisions
update :out.compound c set status = r.decision, checked_by = 'reader', reason = r.reason,
       feature_id = coalesce(f.feature_id, c.feature_id), geom = coalesce(f.geom, c.geom), pt = coalesce(f.pt, c.pt)
  from :out.compound_review r
  left join :fsrc.feature f on f.feature_id = r.feature_id and r.decision = 'accepted'
 where r.compound_id = c.compound_id
   and (r.decision = 'rejected' or r.feature_id = c.feature_id
        or (f.feature_id is not null and exists (select 1 from c_clu u where u.feature_id = r.feature_id
                                                  and 'cmp:' || u.kind || ':' || u.area_key = c.compound_id)));
update :out.compound c set reason = c.reason || '; the reviewed feature is no longer the one chosen'
  from :out.compound_review r where r.compound_id = c.compound_id and c.checked_by = 'rule';

alter table :out.compound add primary key (compound_id);
create index on :out.compound (kind, district_id);
create index on :out.compound using gist (pt);
analyze :out.compound;

select kind, count(*) filter (where status = 'accepted') as accepted, count(*) filter (where status = 'rejected') as rejected,
       count(*) filter (where checked_by = 'reader') as read
  from :out.compound group by 1 order by 1;
