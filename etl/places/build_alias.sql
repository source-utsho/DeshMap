-- Builds <schema>.place_alias__build: every name and known spelling of every place, normalised with
-- public.dm_norm. run.sh swaps it in as <schema>.place_alias. Needs <schema>.place__build.
--
-- alias_norm is NOT unique: the same spelling legitimately names several places (a district, its
-- sadar upazila and its pourashava; the many unions called Rampur). Whoever looks a name up must
-- choose by tier and by where they are looking. `source` says how much to trust a row:
--   name         the place's own Bangla / English name as shown
--   warehouse    the warehouse's spelling of the name, where DeshMap shows a newer one
--   alias        the warehouse alias list (legacy_deshloop.area_alias)
--   outline      the name printed on the outline that was matched to the place
--   cod_ps_2020  the name on the same P-code in the 2020 administrative list
--   website      first label of the council's website (senhatiup.khulna.gov.bd -> senhati)
--   respelling   an old / new or otherwise well-known spelling of a word in one of the above
--   direction    Dakshin / South, Uttar / North, Purba / East, Paschim / West swapped
--   short        the name without the word that says what kind of place it is (Sadar, Paurashava …)
--   acronym      DNCC / DSCC only; skip this source when reading free text
--   joined       a name of several words written as one (Coxsbazar, চরফ্যাশন)

\set ON_ERROR_STOP on
set client_min_messages = warning;

create temp table t_alias (place_id text not null, alias text not null, source text not null, prio int not null);

-- 1. names as shown
insert into t_alias select place_id, name_bn, 'name', 1 from :"schema".place__build;
insert into t_alias select place_id, name_en, 'name', 1 from :"schema".place__build;

-- 2. the warehouse's own spellings and alias list
insert into t_alias select area_id, name_bn, 'warehouse', 2 from src.area;
insert into t_alias select area_id, name_en, 'warehouse', 2 from src.area;
insert into t_alias
select area_id, alias_norm, 'alias', 3 from src.area_alias
where source <> 'hostname' and area_id is not null and alias_norm !~ '\.gov\.bd';

-- 3. names printed on the matched outlines, and 2020 names on the same P-code
insert into t_alias select place_id, shape_name, 'outline', 3 from src.places_union_match;
insert into t_alias
select p.place_id, u.name, 'cod_ps_2020', 3
from :"schema".place__build p
join src.hdx_admin_unit u on u.edition = 'cod_ps_2020' and u.pcode = p.pcode
where u.name is not null and p.tier <> 'national';

-- 4. council website names. Only plain alphabetic labels of four letters or more.
insert into t_alias
select area_id, label, 'website', 5
from (
  select area_id,
         regexp_replace(split_part(regexp_replace(alias_norm, '^www\.', ''), '.', 1), '(up|union)$', '') as label
  from src.area_alias where source = 'hostname' and area_id is not null
) q
where label ~ '^[a-z]{4,}$';

-- A council website "<district>sadar" given to a district's second Sadar ("comillasadar" on
-- Cumilla Sadar Dakkhin; review round 7): that is the first Sadar's name, not this one's.
delete from t_alias a using :"schema".place__build p
 where a.source = 'website' and p.place_id = a.place_id and a.alias ~ 'sadar$'
   and p.name_en ~* '\msadar\s+(dakkhin|dakshin|south|uttar|north|purba|east|paschim|west)$';

-- A bare "Paurashava" (or the placeholder "Paurashava Paurashava") is not a name of anything.
delete from t_alias where public.dm_norm(alias) ~ '^(paurasaba ?|পৌরসভা ?)+$' or btrim(alias) = '';

-- 5. respellings. Each row is one word (as a regular expression, matched on word boundaries,
-- case-insensitive) and a spelling to write instead. The first five are the 2018 official
-- renamings, both ways; the rest are spellings that turn up in government text for the same place.
create temp table t_respell (pattern text, replacement text);
insert into t_respell values
  ('chittagong', 'Chattogram'), ('chattogram', 'Chittagong'), ('chattagram', 'Chattogram'),
  ('comilla', 'Cumilla'), ('cumilla', 'Comilla'),
  ('jessore', 'Jashore'), ('jashore', 'Jessore'),
  ('barisal', 'Barishal'), ('barishal', 'Barisal'),
  ('bogra', 'Bogura'), ('bogura', 'Bogra'),
  ('dhaka', 'Dacca'),
  ('chapai ?na[wb]abganj', 'Chapainawabganj'), ('chapai ?na[wb]abganj', 'Chapai Nawabganj'),
  ('chapai ?na[wb]abganj', 'Chapai Nababganj'), ('chapai ?na[wb]abganj', 'Chapainababganj'),
  ('cox''?s? ?bazar', 'Cox''s Bazar'), ('cox''?s? ?bazar', 'Cox Bazar'),
  ('brahman ?baria', 'Brahmanbaria'), ('brahman ?baria', 'Brahman Baria'), ('brahman ?baria', 'B Baria'),
  ('m[ao]ulvi ?bazar', 'Moulvibazar'), ('m[ao]ulvi ?bazar', 'Maulvibazar'), ('m[ao]ulvi ?bazar', 'Moulvi Bazar'),
  ('m[ao]ulvi ?bazar', 'Maulvi Bazar'), ('m[ao]ulvi ?bazar', 'Moulavibazar'),
  ('jhal[ao]kath?i', 'Jhalokati'), ('jhal[ao]kath?i', 'Jhalakathi'), ('jhal[ao]kath?i', 'Jhalokathi'), ('jhal[ao]kath?i', 'Jhalakati'),
  ('netr[ao]kona', 'Netrokona'), ('netr[ao]kona', 'Netrakona'),
  ('khagrachh?ari', 'Khagrachhari'), ('khagrachh?ari', 'Khagrachari'),
  ('lakshmipur', 'Laxmipur'), ('laxmipur', 'Lakshmipur'), ('lakshmipur', 'Lakkhipur'),
  ('h[ao]biganj', 'Habiganj'), ('h[ao]biganj', 'Hobiganj'),
  ('kishoreg[ao]nj', 'Kishorganj'),
  ('narsingdi', 'Narshingdi'), ('narsingdi', 'Norsingdi'),
  ('sirajganj', 'Serajganj'),
  ('panchagarh', 'Panchagar'), ('panchagarh', 'Ponchogor'),
  ('mymensingh', 'Mymensing'), ('mymensingh', 'Maimansingh'), ('mymensingh', 'Momenshahi'),
  ('joypurhat', 'Jaipurhat'),
  ('jhenaidah', 'Jhenidah'), ('jhenaidah', 'Jhinaidah'), ('jhenaidah', 'Jhenaidaha'),
  ('patuakhali', 'Potuakhali'),
  ('gaibandha', 'Gaibanda'),
  ('nilphamari', 'Nilfamari'),
  ('sylhet', 'Silet'),
  ('bandarban', 'Bandarbon'),
  ('narail', 'Norail'),
  ('naogaon', 'Nawgaon'), ('naogaon', 'Noagaon'),
  ('thakurgaon', 'Thakurgoan'),
  ('barguna', 'Borguna'),
  ('pirojpur', 'Perojpur'), ('pirojpur', 'Firozpur'),
  ('shariatpur', 'Shariyatpur'), ('shariatpur', 'Sariatpur'),
  ('manikganj', 'Manikgonj'), ('faridpur', 'Foridpur'), ('rajbari', 'Rajbari'),
  ('paurashava', 'Pourashava'), ('paurashava', 'Municipality'),
  ('city corporation', 'City Corp');

insert into t_alias
select distinct a.place_id, regexp_replace(a.alias, '\m' || r.pattern || '\M', r.replacement, 'gi'), 'respelling', 6
from t_alias a join t_respell r on a.alias ~* ('\m' || r.pattern || '\M')
where a.alias !~ '[\u0980-\u09FF]';

-- Bangla: the two spellings of "corporation", and পৌরসভা / পৌর সভা.
insert into t_alias
select place_id, replace(alias, 'কর্পোরেশন', 'করপোরেশন'), 'respelling', 6 from t_alias where alias like '%কর্পোরেশন%';
insert into t_alias
select place_id, replace(alias, 'পৌরসভা', 'পৌর সভা'), 'respelling', 6 from t_alias where alias like '%পৌরসভা%';

-- Bangla spellings of district and division names that turn up in project titles (review round 8:
-- "রাঙামাটি" without the conjunct, "চট্রগ্রাম" with র-ফলা; "রাংগামাটি" is রাঙ্গামাটি to dm_norm).
insert into t_alias
select x.id, x.v, 'respelling', 6
  from (values ('D-17', 'রাঙামাটি'), ('D-10', 'চট্রগ্রাম'), ('DIV-2', 'চট্রগ্রাম'), ('D-37', 'যশোহর')) x(id, v)
 where exists (select 1 from :"schema".place__build p where p.place_id = x.id);

-- 6. direction words, Bangla-in-Latin <-> English, on the names themselves (not on respellings of
-- respellings: one hop is enough and keeps the table small).
create temp table t_direction (pattern text, replacement text);
insert into t_direction values
  ('d[ao]k(shin|khin|hin)', 'South'), ('south', 'Dakshin'), ('d[ao]k(shin|khin|hin)', 'Dakkhin'), ('dakkhin', 'Dakshin'),
  ('uttar', 'North'), ('north', 'Uttar'),
  ('purb[ao]', 'East'), ('east', 'Purba'),
  ('p[ao]sh?chim', 'West'), ('west', 'Paschim');

insert into t_alias
select distinct a.place_id, regexp_replace(a.alias, '\m' || d.pattern || '\M', d.replacement, 'gi'), 'direction', 7
from t_alias a join t_direction d on a.alias ~* ('\m' || d.pattern || '\M')
where a.prio <= 3 and a.alias !~ '[\u0980-\u09FF]';

-- 7. the name without the word that says what kind of place it is; brackets opened up:
-- "Kawkhali (Betbunia)" gives "Kawkhali" and "Betbunia".
insert into t_alias
select place_id, short, 'short', min(prio)
from (
  select a.place_id, case when a.prio <= 3 then 8 else 9 end as prio,
         btrim(regexp_replace(regexp_replace(
           regexp_replace(normalize(a.alias, NFC), '\([^)]*\)?', ' ', 'g'),   -- NFC: nukta letters in one form, as in the pattern below
           '\m(sadar|upazila|upazilla|thana|union|paurashava|pourashava|municipality|city corporation|city corp|zila|district|division)\M', ' ', 'gi'),
           '(সদর|উপজেলা|থানা|ইউনিয়ন|ইউনিয়ন|পৌরসভা|পৌর সভা|সিটি কর্পোরেশন|সিটি করপোরেশন|জেলা|বিভাগ)', ' ', 'g')) as short
  from t_alias a where a.prio <= 7
  union all
  select a.place_id, 8, btrim(substring(a.alias from '\(([^)]+)\)'))
  from t_alias a where a.prio <= 3 and a.alias ~ '\([^)]+\)'
) q
where public.dm_norm(short) ~ '[a-z\u0980-\u09FF]{3}'
group by place_id, short;

-- City corporations: "<X> City".
insert into t_alias
select place_id, regexp_replace(alias, '\s+Corporation$', '', 'i'), 'short', 9
from t_alias where prio <= 6 and alias ~* 'city corporation$';
insert into t_alias
select place_id, replace(alias, ' কর্পোরেশন', ''), 'short', 9 from t_alias where prio <= 2 and alias like '%সিটি কর্পোরেশন';

-- Only the two Dhaka initials are added. The others (RCC, BCC, CCC, SCC ...) are also everyday
-- engineering words in tender text (RCC = reinforced cement concrete) and would place works wrongly.
insert into t_alias
select p.place_id, v.acronym, 'acronym', 11
from :"schema".place__build p
join (values ('CC-dhaka_north', 'DNCC'), ('CC-dhaka_south', 'DSCC')) v(place_id, acronym) using (place_id);

-- 8. two words written as one (Coxsbazar, Charfasson, চরফ্যাশন). Only from real names and their
-- short forms, not from respellings of respellings.
insert into t_alias
select distinct place_id, replace(btrim(regexp_replace(translate(alias, '''’.-', ''), '\s+', ' ', 'g')), ' ', ''), 'joined', 10
from t_alias
where prio in (1, 2, 3, 8) and public.dm_norm(alias) ~ '^[^ ]+ [^ ]+$';

-- ---------------------------------------------------------------------------------------------

drop table if exists :"schema".place_alias__build;
create table :"schema".place_alias__build (
  alias_norm text not null,
  place_id text not null,
  alias text not null,
  lang text not null check (lang in ('bn', 'en')),
  source text not null,
  tier text not null,
  primary key (alias_norm, place_id)
);

insert into :"schema".place_alias__build
select distinct on (public.dm_norm(a.alias), a.place_id)
       public.dm_norm(a.alias),
       a.place_id,
       btrim(regexp_replace(a.alias, '\s+', ' ', 'g')),
       case when a.alias ~ '[\u0980-\u09FF]' then 'bn' else 'en' end,
       a.source,
       p.tier
from t_alias a
join :"schema".place__build p on p.place_id = a.place_id
where public.dm_norm(a.alias) <> ''
order by public.dm_norm(a.alias), a.place_id, a.prio, a.alias;

alter table :"schema".place_alias__build
  add constraint place_alias__build_place_fk foreign key (place_id) references :"schema".place__build (place_id);

create index place_alias__build_place on :"schema".place_alias__build (place_id);
-- prefix search (alias_norm like 'kapa%') and fuzzy search (alias_norm % 'kapasia')
create index place_alias__build_prefix on :"schema".place_alias__build (alias_norm text_pattern_ops);
create index place_alias__build_trgm on :"schema".place_alias__build using gin (alias_norm public.gin_trgm_ops);
analyze :"schema".place_alias__build;
