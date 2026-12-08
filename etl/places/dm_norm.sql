-- public.dm_norm(text): the one normaliser for place names and for text that is matched against
-- them. Search and the location matcher must call this same function on both sides of a comparison.
--
-- What it does, in order:
--   1. lower case; compatibility-decompose; drop Latin accents, zero-width joiners / non-joiners,
--      soft hyphens and byte-order marks; recompose. After this the Bangla nukta letters
--      (য় ড় ঢ়) are always "base letter + nukta", whichever way they were typed.
--   2. Bangla: digits become ASCII digits; ya-phala typed as hasanta + য় becomes hasanta + য;
--      ঙ + hasanta becomes ং (গঙ্গা = গংগা); spelling drift that carries no meaning in place names is
--      folded: ী→ি, ূ→ু, ণ→ন, chandrabindu dropped. শ / ষ / স are kept apart.
--   3. apostrophes vanish (Cox's = Coxs); every other character that is not a Latin letter, a digit
--      or a Bangla character becomes a space; spaces collapse.
--   4. Latin transliteration folds: z→j, q→k, v→b, y→i, ph→f, chh→ch, sh→s, ee→i, oo→u,
--      doubled letters collapse (Chattogram = Chatogram), word-final gonj / gunj → ganj.
--      Vowels a / o / u are NOT folded into each other: that would merge different places
--      (Bara / Bora, Char / Chor). Renamings such as Bogra → Bogura are alias rows, not folds.
--
-- It does not remove words (Sadar, Upazila, পৌরসভা …) and never joins words; variants of that kind
-- are separate rows in place_alias.
--
-- Immutable on purpose (it backs indexes and stored columns): it uses normalize() rather than the
-- unaccent dictionary, which is only STABLE. Changing a rule here means rebuilding everything that
-- stores its output (etl/places/run.sh rebuilds place_alias).

create or replace function public.dm_norm(t text) returns text
language sql immutable strict parallel safe
as $fn$
  select btrim(
    regexp_replace(
      regexp_replace(
        replace(replace(replace(replace(replace(
          regexp_replace(
            translate(
              replace(replace(
                normalize(
                  regexp_replace(normalize(lower(t), NFKD), '[\u0300-\u036F\u200B-\u200D\u2060\uFEFF\u00AD]', '', 'g'),
                  NFC),
                '্য়', '্য'), 'ঙ্', 'ং'),
              '০১২৩৪৫৬৭৮৯ীূণzqvy''’‘`ʼঁ',
              '0123456789িুনjkbi'),
            '[^a-z0-9\u0980-\u09FF]+', ' ', 'g'),
          'ph', 'f'), 'chh', 'ch'), 'sh', 's'), 'ee', 'i'), 'oo', 'u'),
        '([a-z])\1+', '\1', 'g'),
      '(gonj|gunj)\M', 'ganj', 'g'))
$fn$;

comment on function public.dm_norm(text) is
  'Normalises a place name or free text for matching (Bangla kept in Bangla). Use on both sides of every comparison. Rules: etl/places/dm_norm.sql; tests: etl/places/dm_norm_test.sql';

-- public.dm_skel(text): a much looser Latin-only key (consonant skeleton, no vowels, no spaces)
-- for comparing two romanisations of the same Bangla name, e.g. "Keorjori" and "Keyarjor".
-- public.dm_bn_skel(text): the same skeleton derived from the Bangla spelling, so a Bangla name can
-- be compared with a romanised one ("কাপাসিয়া" and "Kapasia" both give "kps").
-- Skeletons collide far too easily to be used on their own: only ever compare skeletons of names
-- already known to be in the same small set (the unions of one upazila). Not for search ranking,
-- not for storage. An empty skeleton means "nothing to compare", never a match.
create or replace function public.dm_skel(t text) returns text
language sql immutable strict parallel safe
as $fn$
  select regexp_replace(
           regexp_replace(
             replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
               regexp_replace(regexp_replace(public.dm_norm(t), 'rh\M', 'r', 'g'), '[^a-z]', '', 'g'),   -- garh = গড়
               'x', 'ks'), 'kh', 'k'), 'gh', 'g'), 'th', 't'), 'dh', 'd'), 'bh', 'b'), 'jh', 'j'),
               'ch', 'C'), 'c', 'k'), 'C', 'c'),          -- a c that is not part of ch sounds k (Dacope)
             '[aeiouw]', '', 'g'),
           '([a-z])\1+', '\1', 'g')
$fn$;

create or replace function public.dm_bn_skel(t text) returns text
language sql immutable strict parallel safe
as $fn$
  select regexp_replace(
           replace(replace(replace(
             regexp_replace(
               translate(
                 replace(replace(replace(replace(replace(replace(replace(replace(replace(
                   regexp_replace(public.dm_norm(replace(t, 'ঁ', 'ন্')),   -- chandrabindu is written n in Latin (গাঁও = gaon)
                                  '([^র])্ব', '\1', 'g'),                -- ba-phala is silent (বিশ্বনাথ), but not after reph (পূর্ব)
                   'য়', ''), 'ড়', 'r'), 'ঢ়', 'r'),        -- nukta letters: glide, flapped r
                   'ক্ষ', 'ks'), '্য', ''), 'ঃ', ''),       -- conjunct ksha; ya-phala is not written in Latin
                   'ৃ', 'r'), 'ং', 'N'), 'ঙ', 'N'),
                 'কখগঘচছজঝঞটঠডঢনতথদধপফবভমযরলশষসহৎ',
                 'kkggccjjnttddnttddpfbbmjrlsssht'),
               '[^a-zN]', '', 'g'),
             'Nk', 'nk'), 'Ng', 'ng'), 'N', 'ng'),        -- anusvara is n before k / g, ng elsewhere
           '([a-z])\1+', '\1', 'g')
$fn$;

comment on function public.dm_skel(text) is
  'Loose consonant skeleton of a romanised name. Only for comparing names inside one small candidate set; see etl/places/dm_norm.sql';
comment on function public.dm_bn_skel(text) is
  'Consonant skeleton of a Bangla name, comparable with dm_skel() of its romanisation. Same caveat as dm_skel.';
