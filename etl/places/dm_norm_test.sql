-- Unit tests for public.dm_norm / dm_skel / dm_bn_skel. Fails loudly (exception) on the first
-- broken expectation set. Run on its own:
--   docker exec -i deshmap-pg psql -X -q -v ON_ERROR_STOP=1 -U deshmap -d deshmap -f - < etl/places/dm_norm_test.sql
-- Strings that depend on exact code points are written with U&'' escapes so an editor cannot
-- silently change them.

\set ON_ERROR_STOP on

create temp table t_same (a text, b text, why text);
create temp table t_diff (a text, b text, why text);
create temp table t_exact (input text, expected text, why text);

-- must collide ---------------------------------------------------------------------------------
insert into t_same values
  ('Cox''s Bazar', 'Coxs Bazar', 'apostrophe'),
  ('Cox’s Bazaar', 'COX''S  BAZAR', 'curly apostrophe, doubled letter, case, spaces'),
  ('Kishoreganj', 'Kishoregonj', 'ganj / gonj'),
  ('Munshiganj', 'Munshigonj', 'ganj / gonj'),
  ('Sunamganj', 'Sunamgunj', 'ganj / gunj'),
  ('Shibganj', 'Sibganj', 'sh / s'),
  ('Satkhira', 'Shatkhira', 'sh / s'),
  ('Barisal', 'Barishal', 'sh / s (2018 respelling that happens to fold)'),
  ('Rajshahi', 'Rajsahi', 'sh / s'),
  ('Chattogram', 'Chatogram', 'doubled letter'),
  ('Cumilla', 'Cumila', 'doubled letter'),
  ('Kapasia', 'Kapasiya', 'ia / iya'),
  ('Gazipur', 'Gajipur', 'z / j'),
  ('Hazaribagh', 'Hajaribagh', 'z / j'),
  ('Bhairab', 'Bhairav', 'b / v'),
  ('Baufal', 'Bauphal', 'f / ph'),
  ('Fulbari', 'Phulbari', 'f / ph'),
  ('Chhatak', 'Chatak', 'chh / ch'),
  ('Sreepur', 'Sripur', 'ee / i'),
  ('Noorpur', 'Nurpur', 'oo / u'),
  ('Sylhet', ' sylhet. ', 'punctuation and outer spaces'),
  ('Brahmanbaria Sadar', 'Brahmanbaria-Sadar', 'hyphen'),
  ('B.Baria', 'B Baria', 'dot'),
  ('Ḍhākā', 'Dhaka', 'Latin accents'),
  ('Ward No-05', 'ward no 05', 'punctuation'),
  -- Bangla
  (U&'কাপাসি\09DFা', U&'কাপাসি\09AF\09BCা', 'য় as one code point / as য + nukta'),
  (U&'বা\09DCি', U&'বা\09A1\09BCি', 'ড় as one code point / as ড + nukta'),
  ('গঙ্গাচড়া', 'গংগাচড়া', 'ঙ্গ / ংগ'),
  ('চাঁদপুর', 'চাদপুর', 'chandrabindu'),
  ('সরিষাবাড়ী', 'সরিষাবাড়ি', 'ী / ি'),
  ('নোয়াখালী', 'নোয়াখালি', 'ী / ি'),
  ('পূর্বধলা', 'পুর্বধলা', 'ূ / ু'),
  ('হরিণাকুন্ডু', 'হরিনাকুন্ডু', 'ণ / ন'),
  (U&'র\200D্যাব', 'র্যাব', 'zero-width joiner'),
  (U&'কক্স\200Cবাজার', 'কক্সবাজার', 'zero-width non-joiner'),
  (U&'ক\09C7\09BEম্পানীগঞ্জ', U&'ক\09CBম্পানীগঞ্জ', 'o-kar typed as two signs / as one'),
  (U&'সত্\09DF', 'সত্য', 'ya-phala typed with য়'),
  ('৫ নং ওয়ার্ড', '5 নং ওয়ার্ড', 'Bangla digits'),
  ('ঢাকা।', '  ঢাকা ', 'danda and spaces'),
  ('কুমিল্লা (সদর)', 'কুমিল্লা সদর', 'brackets');

-- must not collide ----------------------------------------------------------------------------
insert into t_diff values
  ('Chittagong', 'Chattogram', 'renaming: an alias row, not a fold'),
  ('Comilla', 'Cumilla', 'renaming: an alias row, not a fold'),
  ('Jessore', 'Jashore', 'renaming: an alias row, not a fold'),
  ('Bogra', 'Bogura', 'renaming: an alias row, not a fold'),
  ('Rampur', 'Rampura', 'different places'),
  ('Raipur', 'Raipura', 'Lakshmipur / Narsingdi upazilas'),
  ('Kalia', 'Kalai', 'Narail / Joypurhat upazilas'),
  ('Bara', 'Bora', 'a / o is not folded'),
  ('Char', 'Chor', 'a / o is not folded'),
  ('Kaliganj', 'Kaliakair', 'different places'),
  ('Daulatpur', 'Daulatkhan', 'different places'),
  ('Nagarpur', 'Nagarkanda', 'different places'),
  ('Gopalganj', 'Gopalpur', 'different places'),
  ('Mohanpur', 'Mohanganj', 'different places'),
  ('Patiya', 'Hatiya', 'different places'),
  ('Paba', 'Pabna', 'different places'),
  ('Bagha', 'Baga', 'aspirates are kept'),
  ('Dhaka', 'Daka', 'aspirates are kept'),
  ('Cox''s Bazar', 'Coxsbazar', 'words are never joined (a separate alias row does that)'),
  ('Bogura Sadar', 'Bogura', 'words are never dropped'),
  ('Ward 5', 'Ward 15', 'digits matter'),
  ('ঢাকা', 'টাকা', 'different words'),
  ('কালিয়া', 'কালাই', 'different places'),
  ('রায়পুর', 'রায়পুরা', 'different places'),
  ('শিবপুর', 'সিবপুর', 'শ and স are kept apart'),
  ('চর', 'চড়', 'র and ড় are kept apart'),
  ('বগুড়া', 'বগুরা', 'ড় and র are kept apart'),
  ('Dhaka', 'ঢাকা', 'scripts are never transliterated');

-- exact outputs (so the stored form itself cannot drift unnoticed) -----------------------------
insert into t_exact values
  ('  Cox’s   BAZAR (Sadar) ', 'coxs bajar sadar', 'the canonical example'),
  ('Chattogram City Corporation', 'chatogram citi corporation', 'y -> i, doubled letters'),
  ('Shahjadpur', 'sahjadpur', 'sh -> s'),
  ('Manikgonj Sadar', 'manikganj sadar', 'word-final gonj'),
  ('Gonjer Hat', 'gonjer hat', 'gonj only at the end of a word'),
  ('ঢাকা উত্তর সিটি কর্পোরেশন', 'ঢাকা উত্তর সিটি কর্পোরেশন', 'plain Bangla is left alone'),
  ('Dhaka (ঢাকা)', 'dhaka ঢাকা', 'mixed scripts'),
  ('', '', 'empty'),
  ('!!!', '', 'only punctuation');

do $$
declare bad text;
begin
  select string_agg(format('%s | %s (%s) -> [%s] vs [%s]', a, b, why, public.dm_norm(a), public.dm_norm(b)), E'\n')
    into bad from t_same where public.dm_norm(a) is distinct from public.dm_norm(b);
  if bad is not null then raise exception E'dm_norm: pairs that must collide do not:\n%', bad; end if;

  select string_agg(format('%s | %s (%s) -> [%s]', a, b, why, public.dm_norm(a)), E'\n')
    into bad from t_diff where public.dm_norm(a) = public.dm_norm(b);
  if bad is not null then raise exception E'dm_norm: pairs that must NOT collide do:\n%', bad; end if;

  select string_agg(format('[%s] (%s) -> [%s], expected [%s]', input, why, public.dm_norm(input), expected), E'\n')
    into bad from t_exact where public.dm_norm(input) is distinct from expected;
  if bad is not null then raise exception E'dm_norm: wrong output:\n%', bad; end if;

  -- idempotent: normalising twice changes nothing
  select string_agg(a, ', ') into bad
  from (select a from t_same union select b from t_same union select a from t_diff union select b from t_diff) s
  where public.dm_norm(public.dm_norm(a)) <> public.dm_norm(a);
  if bad is not null then raise exception 'dm_norm is not idempotent for: %', bad; end if;

  if public.dm_norm(null) is not null then raise exception 'dm_norm(null) must be null'; end if;

  -- declared immutable and parallel safe: it backs indexes
  if (select count(*) from pg_proc where proname in ('dm_norm', 'dm_skel', 'dm_bn_skel')
        and pronamespace = 'public'::regnamespace and provolatile = 'i' and proparallel = 's') <> 3 then
    raise exception 'dm_norm / dm_skel / dm_bn_skel must be immutable and parallel safe';
  end if;
end $$;

-- skeletons: a romanisation against another romanisation, and against the Bangla spelling --------
create temp table t_skel (en text, other text, is_bangla boolean, same boolean);
insert into t_skel values
  ('Keorjori', 'Keyarjor', false, true),
  ('Arong Ghata', 'Aranghata', false, true),
  ('Boromasua', 'Bara Machhua', false, false),      -- s / chh: not folded, the Bangla spelling decides
  ('Rampur', 'Rajpur', false, false),
  ('Kapasia', 'কাপাসিয়া', true, true),
  ('Gangachara', 'গঙ্গাচড়া', true, true),
  ('Lakshmipur', 'লক্ষ্মীপুর', true, true),
  ('Bishwanath', 'বিশ্বনাথ', true, true),
  ('Purbadhala', 'পূর্বধলা', true, true),
  ('Panchagarh', 'পঞ্চগড়', true, true),
  ('Khadergaon', 'খাদেরগাঁও', true, true),
  ('Shankarpur', 'শংকরপুর', true, true),
  ('Rangpur', 'রংপুর', true, true),
  ('Dacope', 'দাকোপ', true, true),
  ('Kapasia', 'কালিয়া', true, false);

do $$
declare bad text;
begin
  select string_agg(format('%s | %s -> [%s] vs [%s], expected same=%s', en, other, public.dm_skel(en),
                           case when is_bangla then public.dm_bn_skel(other) else public.dm_skel(other) end, same), E'\n')
    into bad from t_skel
   where (public.dm_skel(en) = case when is_bangla then public.dm_bn_skel(other) else public.dm_skel(other) end) <> same;
  if bad is not null then raise exception E'dm_skel / dm_bn_skel:\n%', bad; end if;
end $$;

\echo 'dm_norm tests passed'
