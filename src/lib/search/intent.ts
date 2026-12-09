// Words that say what kind of work, which stage or which tier of place a person means
// ("কাপাসিয়া রাস্তা", "gazipur school", "savar tender", "kapasia upazila"). Isomorphic and pure.
//
// A type word widens the text match to the words the data uses for that type (a Bangla reader
// types রাস্তা; the Bangla headlines say সড়কের কাজ, the English titles "road") and, with a place,
// offers that place's feed filtered by type. A stage word offers the place's feed filtered by stage
// and is not matched as text ("tender" is rarely in a title). A tier word chooses between places of
// the same name (Kapasia upazila, Kapasia union) and is not matched as text either.

import type { PlaceTier, StageKey, WorkType } from '../i18n/glossary';
import { fold } from './normalize';
import type { QueryWord } from './query';

/**
 * Stems per work type, in the forms people type: English, Bangla, and Bangla written in Latin
 * letters ("rasta"). A Bangla stem matches the word with any ending (রাস্তা → রাস্তার, রাস্তায়).
 * Only words that name the type on their own; "building", "ভবন" or "supply" do not.
 */
export const TYPE_WORDS: Record<Exclude<WorkType, 'other' | 'building_other'>, string[]> = {
  road: ['road', 'roads', 'rasta', 'raasta', 'sorok', 'sarak', 'sharok', 'highway', 'রাস্তা', 'সড়ক', 'সরক', 'মহাসড়ক', 'কার্পেটিং', 'পাকাকরণ'],
  bridge_culvert: ['bridge', 'bridges', 'culvert', 'culverts', 'setu', 'shetu', 'bridj', 'kalvert', 'সেতু', 'ব্রিজ', 'ব্রীজ', 'কালভার্ট', 'সাঁকো'],
  building_education: ['school', 'schools', 'college', 'madrasa', 'madrasah', 'madrasha', 'university', 'iskul', 'skul', 'স্কুল', 'বিদ্যালয়', 'বিদ্যালয়', 'কলেজ', 'মাদ্রাসা', 'মাদরাসা', 'বিশ্ববিদ্যালয়', 'বিশ্ববিদ্যালয়'],
  building_health: ['hospital', 'clinic', 'haspatal', 'হাসপাতাল', 'ক্লিনিক', 'স্বাস্থ্য'],
  water_sanitation: ['tubewell', 'tube-well', 'sanitation', 'latrine', 'toilet', 'nolkup', 'নলকূপ', 'নলকুপ', 'টিউবওয়েল', 'টিউবওয়েল', 'শৌচাগার', 'ল্যাট্রিন', 'পয়ঃনিষ্কাশন', 'পয়ঃনিষ্কাশন'],
  irrigation_embankment: ['embankment', 'irrigation', 'canal', 'dam', 'khal', 'bandh', 'বাঁধ', 'খাল', 'সেচ', 'খনন'],
  electricity: ['electricity', 'electric', 'electrification', 'bidyut', 'biddut', 'বিদ্যুৎ', 'বিদ্যুত', 'বৈদ্যুতিক'],
  market_ghat: ['market', 'bazar', 'bazaar', 'ghat', 'hat', 'হাট', 'বাজার', 'ঘাট'],
  religious_community: ['mosque', 'masjid', 'temple', 'mandir', 'eidgah', 'graveyard', 'মসজিদ', 'মন্দির', 'ঈদগাহ', 'কবরস্থান', 'শ্মশান', 'গোরস্থান'],
  vehicles_equipment: ['vehicle', 'vehicles', 'jeep', 'truck', 'ambulance', 'গাড়ি', 'গাড়ী', 'যানবাহন', 'অ্যাম্বুলেন্স'],
  medical_supplies: ['medicine', 'medicines', 'drugs', 'osudh', 'oshudh', 'ওষুধ', 'ঔষধ'],
  it_office_supplies: ['computer', 'computers', 'laptop', 'printer', 'কম্পিউটার', 'ল্যাপটপ'],
  food_relief: ['food', 'rice', 'relief', 'খাদ্য', 'চাল', 'ত্রাণ'],
  repair_maintenance: ['repair', 'maintenance', 'meramot', 'মেরামত', 'সংস্কার', 'রক্ষণাবেক্ষণ'],
  consultancy_services: ['consultancy', 'consultant', 'consulting', 'পরামর্শ', 'পরামর্শক'],
};

/**
 * The words the data itself uses for each type, which a type word adds to the text match: the
 * headline's type phrase (etl.work_type_phrase: "Road work" / "সড়কের কাজ") and the common
 * title words. Only whole words; each is a lexeme of `pub.work.search` as stored.
 */
export const TYPE_DATA_WORDS: Record<keyof typeof TYPE_WORDS, string[]> = {
  road: ['road', 'roads', 'সড়কের', 'রাস্তা', 'রাস্তার'],
  bridge_culvert: ['bridge', 'culvert', 'সেতু', 'কালভার্টের', 'কালভার্ট'],
  building_education: ['school', 'college', 'madrasa', 'শিক্ষা', 'বিদ্যালয়ের'],
  building_health: ['health', 'hospital', 'স্বাস্থ্য', 'হাসপাতাল'],
  water_sanitation: ['sanitation', 'water', 'পয়ঃনিষ্কাশনের', 'নলকূপ'],
  irrigation_embankment: ['irrigation', 'embankment', 'সেচ', 'বাঁধের'],
  electricity: ['electricity', 'বিদ্যুতের'],
  market_ghat: ['market', 'ghat', 'হাট-বাজার', 'ঘাটের'],
  religious_community: ['religious', 'mosque', 'ধর্মীয়', 'মসজিদ'],
  vehicles_equipment: ['vehicles', 'vehicle', 'যানবাহন'],
  medical_supplies: ['medicine', 'medical', 'ওষুধ'],
  it_office_supplies: ['computers', 'computer', 'কম্পিউটার'],
  food_relief: ['food', 'relief', 'খাদ্য'],
  repair_maintenance: ['repair', 'maintenance', 'মেরামত', 'রক্ষণাবেক্ষণের'],
  consultancy_services: ['consultancy', 'services', 'পরামর্শ'],
};

/** Words that mean a stage. Kept short: only words that can mean nothing else in a search. */
export const STAGE_WORDS: Partial<Record<StageKey, string[]>> = {
  tender_open: ['tender', 'tenders', 'tendar', 'টেন্ডার', 'দরপত্র'],
  under_way: ['ongoing', 'চলমান', 'চলতি'],
  completed: ['completed', 'সম্পন্ন', 'সমাপ্ত'],
};

/** Words that name a tier of place. "Sadar" is part of a name, not a tier. */
export const TIER_WORDS: Record<PlaceTier, string[]> = {
  division: ['division', 'বিভাগ'],
  district: ['district', 'zila', 'zilla', 'jela', 'jila', 'জেলা'],
  upazila: ['upazila', 'upazilla', 'upojela', 'upozila', 'thana', 'উপজেলা', 'থানা'],
  city_corporation: ['city', 'corporation', 'সিটি', 'কর্পোরেশন', 'করপোরেশন'],
  pourashava: ['pourashava', 'paurashava', 'pourasava', 'pouroshova', 'municipality', 'পৌরসভা'],
  union: ['union', 'unions', 'ইউনিয়ন', 'ইউনিয়ন', 'ইউপি'],
};

export interface WordMeaning {
  type?: keyof typeof TYPE_WORDS;
  stage?: StageKey;
  tier?: PlaceTier;
}

type Dict<K extends string> = { key: K; stem: string; bangla: boolean }[];

function dictionary<K extends string>(source: Partial<Record<K, string[]>>): Dict<K> {
  const out: Dict<K> = [];
  for (const [key, stems] of Object.entries(source) as [K, string[]][]) {
    for (const stem of stems) out.push({ key, stem: fold(stem), bangla: /[\u0980-\u09FF]/.test(stem) });
  }
  // Longest stems first, so "মহাসড়ক" is read before "সড়ক".
  return out.sort((a, b) => b.stem.length - a.stem.length);
}

const TYPES = dictionary(TYPE_WORDS);
const STAGES = dictionary(STAGE_WORDS);
const TIERS = dictionary(TIER_WORDS);

// Endings a Bangla stem takes in titles and speech: of (-র, -এর), in (-য়, -এ, -তে), the article
// (-টি, -টা), plurals (-গুলো, -সমূহ) and their combinations. A list, not "any few letters", because
// many place names begin with a stem: ঘাটাইল is a place, not a ghat; হাটহাজারী is not a market.
const BANGLA_ENDINGS = new Set(
  ['র', 'ের', 'য়', 'এ', 'ে', 'তে', 'য়ে', 'টি', 'টা', 'টির', 'টায়', 'গুলো', 'গুলি', 'গুলোর', 'গুলির', 'সমূহ', 'সমূহের', 'ও', 'ই'].map(fold),
);

function matches(word: QueryWord, folded: string, entry: { stem: string; bangla: boolean }): boolean {
  if (folded === entry.stem) return true;
  if (entry.bangla) return folded.startsWith(entry.stem) && BANGLA_ENDINGS.has(folded.slice(entry.stem.length));
  // A word still being typed means the first stem it begins ("scho" → school), from three letters.
  return word.prefix && word.script !== 'bn' && folded.length >= 3 && entry.stem.startsWith(folded);
}

function lookup<K extends string>(dict: Dict<K>, word: QueryWord): K | undefined {
  const folded = fold(word.text);
  return dict.find((entry) => matches(word, folded, entry))?.key;
}

/** What a word means beyond its letters, if anything. */
export function wordMeaning(word: QueryWord): WordMeaning {
  const meaning: WordMeaning = {};
  const tier = lookup(TIERS, word);
  if (tier) return { tier };
  const stage = lookup(STAGES, word);
  if (stage) return { stage };
  const type = lookup(TYPES, word);
  if (type) meaning.type = type;
  return meaning;
}
