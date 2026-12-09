// Bangla place names, for the check that an explanation names no place its fact sheet does not
// (./validate.ts placesNamed). Each Bangla name maps to the English names of the places it can
// mean, because the sheet often names a place only in English, inside the published title
// ("… from Fenchuganj, Sylhet, to … Lalmonirhat"): writing ফেঞ্চুগঞ্জ for that is right, not new.
// Server only; read once per process from `pub.place` and `pub.place_alias` (about 8,000 names).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { nfc } from './facts';
import type { Gazetteer } from './validate';

// Place names that are also everyday words in these texts: a union called "সদর" or "বাজার" must
// not make every sentence with that word suspect. Found by running the check over real answers.
const COMMON_WORDS = new Set(
  [
    'সদর', 'বাজার', 'চর', 'নতুন', 'পুরাতন', 'উত্তর', 'দক্ষিণ', 'পূর্ব', 'পশ্চিম', 'মধ্য', 'নদী', 'খাল', 'পৌরসভা', 'ইউনিয়ন',
    'উপজেলা', 'জেলা', 'বিভাগ', 'সিটি', 'রোড', 'স্কুল', 'হাট', 'ঘাট', 'বন্দর', 'কলেজ', 'সরকার', 'সরকারি', 'পানি', 'বিদ্যুৎ',
    'শিক্ষা', 'স্বাস্থ্য', 'মসজিদ', 'মন্দির', 'রাস্তা', 'সেতু', 'পাকা', 'কাঁচা', 'ভবন',
  ].map(nfc),
);

/** A name as the check compares it: NFC, no joiners, Bangla words separated by one space. */
export function gazetteerKey(name: string): string {
  return nfc(name)
    .replace(/[‌‍]/g, '')
    .split(/[^ঀ-৿]+/u)
    .filter(Boolean)
    .join(' ');
}

/** Adds a place's names; exported for tests. */
export function addPlace(map: Map<string, string[]>, bnNames: string[], enNames: string[]): void {
  const en = [...new Set(enNames.map((n) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).filter((n) => n.length >= 3))];
  for (const bn of bnNames) {
    const key = gazetteerKey(bn);
    // Two-letter names ("চর") collide with too many words to be a useful signal.
    if ([...key].length < 3 || COMMON_WORDS.has(key)) continue;
    const list = map.get(key) ?? [];
    for (const e of en) if (!list.includes(e)) list.push(e);
    map.set(key, list);
  }
}

let cached: { at: number; names: Gazetteer } | null = null;
const TTL_MS = 60 * 60 * 1000;

export async function loadGazetteer(db: Sql = defaultSql): Promise<Gazetteer> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.names;
  const rows = await db<{ bn: string[]; en: string[] }[]>`
    select array_remove(array_agg(distinct n.name) filter (where n.lang = 'bn'), null) as bn,
           array_remove(array_agg(distinct n.name) filter (where n.lang = 'en'), null) as en
      from (
        select place_id, name_bn as name, 'bn' as lang from pub.place where name_bn is not null
        union all select place_id, name_en, 'en' from pub.place where name_en is not null
        union all select place_id, alias, lang from pub.place_alias
      ) n
     group by n.place_id`;
  const names = new Map<string, string[]>();
  for (const r of rows) addPlace(names, r.bn.filter((n) => /[ঀ-৿]/u.test(n)), r.en);
  cached = { at: Date.now(), names };
  return names;
}
