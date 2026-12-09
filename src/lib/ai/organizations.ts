// Bangla names of the organisations that buy most often, and of the funding words e-GP prints.
// e-GP publishes these in English only. A farmer reads "স্থানীয় সরকার প্রকৌশল অধিদপ্তর" more easily
// than "Local Government Engineering Department (LGED)", and the explanation may only use names the
// fact sheet gives it (src/lib/ai/validate.ts), so the official Bangla name is given here once, by a
// person, instead of being guessed by the model. An organisation that is not listed keeps its
// English name in the Bangla text. Only official names that are certain belong here.

const ORGANIZATIONS: Record<string, string> = {
  'local government engineering department': 'স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি)',
  'roads and highways department': 'সড়ক ও জনপথ অধিদপ্তর',
  'directorate general of health services': 'স্বাস্থ্য অধিদপ্তর',
  'bangladesh police': 'বাংলাদেশ পুলিশ',
  'prisons directorate': 'কারা অধিদপ্তর',
  'education engineering department': 'শিক্ষা প্রকৌশল অধিদপ্তর',
  'directorate of technical education': 'কারিগরি শিক্ষা অধিদপ্তর',
  'bangladesh power development board': 'বাংলাদেশ বিদ্যুৎ উন্নয়ন বোর্ড',
  'public works department': 'গণপূর্ত অধিদপ্তর',
  'bangladesh water development board': 'বাংলাদেশ পানি উন্নয়ন বোর্ড',
  'bangladesh agricultural development corporation': 'বাংলাদেশ কৃষি উন্নয়ন কর্পোরেশন (বিএডিসি)',
  'bangladesh railway': 'বাংলাদেশ রেলওয়ে',
  'rural electrification board': 'বাংলাদেশ পল্লী বিদ্যুতায়ন বোর্ড',
  'department of agricultural extension': 'কৃষি সম্প্রসারণ অধিদপ্তর',
  'dhaka water supply and sewerage authority': 'ঢাকা ওয়াসা',
  'health engineering department': 'স্বাস্থ্য প্রকৌশল অধিদপ্তর',
  'civil aviation authority of bangladesh': 'বাংলাদেশ বেসামরিক বিমান চলাচল কর্তৃপক্ষ',
  'chittagong city corporation': 'চট্টগ্রাম সিটি কর্পোরেশন',
  'department of public health engineering': 'জনস্বাস্থ্য প্রকৌশল অধিদপ্তর',
  'chittagong port authority': 'চট্টগ্রাম বন্দর কর্তৃপক্ষ',
  'national board of revenue': 'জাতীয় রাজস্ব বোর্ড',
  'bangladesh atomic energy commission': 'বাংলাদেশ পরমাণু শক্তি কমিশন',
  'department of fisheries': 'মৎস্য অধিদপ্তর',
  'department of printing and publications': 'মুদ্রণ ও প্রকাশনা অধিদপ্তর',
  'forest department': 'বন অধিদপ্তর',
  'bangladesh coast guard force': 'বাংলাদেশ কোস্ট গার্ড',
  'directorate general of food': 'খাদ্য অধিদপ্তর',
  'dhaka north city corporation': 'ঢাকা উত্তর সিটি কর্পোরেশন',
  'dhaka south city corporation': 'ঢাকা দক্ষিণ সিটি কর্পোরেশন',
  'university of dhaka': 'ঢাকা বিশ্ববিদ্যালয়',
  'bangladesh inland water transport authority': 'বাংলাদেশ অভ্যন্তরীণ নৌপরিবহন কর্তৃপক্ষ',
  'directorate of secondary and higher education': 'মাধ্যমিক ও উচ্চশিক্ষা অধিদপ্তর',
  'directorate of primary education': 'প্রাথমিক শিক্ষা অধিদপ্তর',
  'department of livestock services': 'প্রাণিসম্পদ অধিদপ্তর',
  'bangladesh army': 'বাংলাদেশ সেনাবাহিনী',
  'bangladesh navy': 'বাংলাদেশ নৌবাহিনী',
  'bangladesh air force': 'বাংলাদেশ বিমানবাহিনী',
  'fire service and civil defence': 'ফায়ার সার্ভিস ও সিভিল ডিফেন্স অধিদপ্তর',
  'department of disaster management': 'দুর্যোগ ব্যবস্থাপনা অধিদপ্তর',
  'directorate general of family planning': 'পরিবার পরিকল্পনা অধিদপ্তর',
  'department of social services': 'সমাজসেবা অধিদপ্তর',
  'department of environment': 'পরিবেশ অধিদপ্তর',
};

/** Lowercase, "&" read as "and", an acronym in brackets and punctuation dropped. */
function key(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * The official Bangla name of a buying organisation, or null when it is not in the list.
 * "Zilla Parishad, Gazipur" and "Upazila Parishad Paba" are councils: their place is named in the
 * fact sheet's places, not here.
 */
export function organizationBn(name: string | null | undefined): string | null {
  if (!name) return null;
  return ORGANIZATIONS[key(name)] ?? null;
}

const FUNDING: Record<string, { bn: string; en: string }> = {
  government: { bn: 'সরকারি টাকা', en: 'government money' },
  'own fund': { bn: 'প্রতিষ্ঠানের নিজস্ব তহবিল', en: 'the organisation’s own fund' },
  'aid or grant': { bn: 'বিদেশি ঋণ বা অনুদান', en: 'foreign aid or grant' },
  'other source fund': { bn: 'অন্য উৎসের তহবিল', en: 'another source of funds' },
};

/**
 * e-GP's "budget type" in plain words, in both languages: "Government, Aid or Grant" →
 * "সরকারি টাকা ও বিদেশি ঋণ বা অনুদান". Null when a part is not a known word (then the English is shown as printed).
 */
export function fundingWords(source: string | null | undefined): { bn: string; en: string } | null {
  if (!source) return null;
  const parts = source
    .toLowerCase()
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const words = parts.map((p) => FUNDING[p]);
  if (words.some((w) => !w)) return null;
  const unique = words.filter((w, i) => words.findIndex((x) => x!.bn === w!.bn) === i) as { bn: string; en: string }[];
  return {
    bn: unique.map((w) => w.bn).join(' ও '),
    en: unique.map((w) => w.en).join(' and '),
  };
}

/** The English name of an organisation listed above, from its Bangla name; null when not listed. */
/** One spelling for a Bangla name: NFC (so য় is always য + nukta), brackets and extra spaces dropped. */
const bnKey = (name: string) => name.normalize('NFC').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
const ENGLISH_OF_BANGLA = new Map(Object.entries(ORGANIZATIONS).map(([en, bn]) => [bnKey(bn), en]));
const SMALL_WORDS = new Set(['and', 'of', 'the', 'for']);

/**
 * A buying office's name for the page's language. Some sources (the Annual Development Programme)
 * name the agency in Bangla only; on an English page a known one reads in English ("স্থানীয় সরকার
 * প্রকৌশল অধিদপ্তর" → "Local Government Engineering Department"; review round 1, 9 Dec 2026).
 * Any other name is shown as published.
 */
export function officeNameFor(name: string, lang: 'bn' | 'en'): string {
  if (lang !== 'en' || !/[ঀ-৿]/u.test(name)) return name;
  const en = ENGLISH_OF_BANGLA.get(bnKey(name));
  if (!en) return name;
  return en
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
