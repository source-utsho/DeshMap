// The gold set (docs/LOCATE.md "The gold set"; app.loc_gold, migration 303): the stratum a work is
// drawn into, which gazetteer features can be its site, the seeded rank and hold-out split, and
// how a method is scored against it (each gold row carries its own tolerance).

import { createHash } from 'node:crypto';
import { median, wilsonLower } from './eval';

export const GOLD_CLASSES = [
  'road',
  'bridge',
  'education',
  'health',
  'government',
  'embankment',
  'water',
  'market',
  'religious',
  'other',
] as const;
export type GoldClass = (typeof GOLD_CLASSES)[number];

export const GOLD_SEED = 'dm-k5-20261223';

const WORDS: [GoldClass, RegExp][] = [
  ['bridge', /\b(bridge|culvert|box cell|setu|sanko)\b/i],
  ['education', /\b(school|college|madras+ah?|madrasha|dakhil|alim|fazil|kamil|university|vidyalaya|bidyalaya?|biddaloy)\b/i],
  ['religious', /\b(mosque|masjid|mosjid|jame|mandir|mondir|temple|eid ?gah|graveyard|gorosthan|kabarsthan|church|pagoda|crematorium|shoshan|shasan)\b/i],
  ['health', /\b(hospital|clinic|health|uhc|fwc|family welfare)\b/i],
  ['market', /\b(bazar|bazaar|hat|haat|market|ghat|growth cent(er|re))\b/i],
  ['government', /\b(parishad|office|bhaban|bhavan|complex|quarters?|dormitory|thana|police|court|land office|tahsil|kachari)\b/i],
  ['embankment', /\b(embankment|khal|canal|river|re-?excavation|dyke|sluice|regulator)\b/i],
  ['road', /\b(road|rd|path|sarak|highway|pavement|hbb|carpeting)\b/i],
];

const BY_TYPE: Record<string, GoldClass> = {
  road: 'road',
  bridge_culvert: 'bridge',
  building_education: 'education',
  building_health: 'health',
  market_ghat: 'market',
  irrigation_embankment: 'embankment',
  water_sanitation: 'water',
};

/**
 * The stratum of a work: its work type when that names an asset, otherwise the first asset word of
 * its title (repairs, "other" buildings, religious works, which are often madrasas ...), otherwise
 * by type: a building of no named kind counts as a government building (most are offices,
 * quarters, complexes), a religious work as religious, the rest as 'other'.
 */
export function goldClass(workType: string | null, title: string | null): GoldClass {
  const byType = workType ? BY_TYPE[workType] : undefined;
  if (byType) return byType;
  const t = title ?? '';
  for (const [cls, re] of WORDS) if (re.test(t)) return cls;
  return workType === 'building_other' ? 'government' : workType === 'religious_community' ? 'religious' : 'other';
}

/**
 * Whether a mapped feature of this kind can be the site of a work of this class. Settlements and
 * place centres never are (rule 3, "never a centroid"); a river can only be an embankment's.
 */
export function kindFits(cls: GoldClass, kindGroup: string, kind: string | null): boolean {
  if (kindGroup === 'settlement') return false;
  switch (cls) {
    case 'education':
    case 'religious':
    case 'health':
      return kindGroup === cls;
    case 'market':
      return kindGroup === 'market' || (kindGroup === 'crossing' && kind === 'ghat');
    case 'government':
      return kindGroup === 'council' || kindGroup === 'other';
    case 'bridge':
      return kindGroup === 'crossing' && kind !== 'ghat';
    case 'embankment':
      return kindGroup === 'water';
    case 'road':
      return false; // a road's truth is its LGED line, never a landmark beside it
    case 'water':
    case 'other':
      return kindGroup !== 'water';
  }
}

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

/** The seeded sampling rank inside a class (the fixtures' rule: md5 of '<seed>:<class>:<record_id>'). */
export function goldRank(seed: string, cls: string, recordId: string): string {
  return md5(`${seed}:${cls}:${recordId}`);
}

/**
 * Hold-out split: inside each class, rows ordered by md5('<seed>:split:<record_id>') alternate
 * holdout, dev, holdout, ... so each class is halved exactly (the odd one goes to holdout) and the
 * split is reproducible from the seed. Gates are measured on holdout only; rule tuning sees dev only.
 */
export function goldSplit<T extends { recordId: string; cls: string }>(
  seed: string,
  rows: T[],
): Map<string, 'dev' | 'holdout'> {
  const out = new Map<string, 'dev' | 'holdout'>();
  const byClass = new Map<string, T[]>();
  for (const r of rows) byClass.set(r.cls, [...(byClass.get(r.cls) ?? []), r]);
  for (const list of byClass.values()) {
    list
      .map((r) => ({ r, k: md5(`${seed}:split:${r.recordId}`) }))
      .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
      .forEach(({ r }, i) => out.set(r.recordId, i % 2 === 0 ? 'holdout' : 'dev'));
  }
  return out;
}

export interface GoldPlacement {
  /** Metres from the method's placement to the gold geometry; null when the method placed nothing. */
  errorM: number | null;
  toleranceM: number;
}

export interface GoldScore {
  nGold: number;
  nPlaced: number;
  hits: number;
  /** hits / placed: what a gate's precision bar is judged on */
  precision: number;
  wilsonLo: number;
  /** hits / gold works: how much of the gold set the method gets right */
  recall: number;
  medianErrM: number | null;
}

export function scoreGold(rows: GoldPlacement[]): GoldScore {
  const placed = rows.filter((r): r is { errorM: number; toleranceM: number } => r.errorM != null);
  const hits = placed.filter((r) => r.errorM <= r.toleranceM).length;
  return {
    nGold: rows.length,
    nPlaced: placed.length,
    hits,
    precision: placed.length ? hits / placed.length : 0,
    wilsonLo: wilsonLower(hits, placed.length),
    recall: rows.length ? hits / rows.length : 0,
    medianErrM: median(placed.map((r) => r.errorM)),
  };
}

export interface HomePoint {
  lat: number;
  lon: number;
}

/** "lat,lon" inside Bangladesh's box, or null when not given. */
export function parseHomePoint(s: string | undefined): HomePoint | null {
  if (!s) return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m) throw new Error('--home-point is "lat,lon" in decimal degrees');
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (lat < 20.3 || lat > 26.8 || lon < 88 || lon > 92.8) throw new Error('--home-point is not in Bangladesh');
  return { lat, lon };
}

/** Walked when within the walking radius and fewer than `maxFoot` are walked already; else satellite. */
export function walkMode(km: number | null, walkKm: number, onFootSoFar: number, maxFoot = 20): 'foot' | 'satellite' {
  return km != null && km <= walkKm && onFootSoFar < maxFoot ? 'foot' : 'satellite';
}

// Institution words as public.dm_norm spells them (school -> schul, office -> ofice, bazar -> bajar).
const INST_NORM: Partial<Record<GoldClass, string[]>> = {
  education: ['schul', 'colege', 'madrasa', 'dakhil', 'alim', 'fajil', 'kamil', 'unibersiti', 'high', 'primari'],
  health: ['hospital', 'clinic', 'health', 'uhc', 'fwc', 'medical'],
  market: ['bajar', 'hat', 'market', 'ghat'],
  bridge: ['bridge', 'culbert', 'setu'],
  embankment: ['khal', 'canal', 'riber', 'nadi', 'bil', 'embankment', 'dam'],
  government: ['parisad', 'ofice', 'bhaban', 'complex', 'kuarter', 'thana'],
  religious: ['moskue', 'masjid', 'mosjid', 'jame', 'mandir', 'mondir', 'temple', 'eidgah', 'idgah', 'grabeiard', 'church'],
};

/**
 * Whether the title names the feature as an institution of the class: its core followed, within
 * three words, by one of the class's institution words ("rampur gobt primari schul"). A core that
 * is only a village or union name ("rampur union", "rampur bajar jame moskue" for a school) is not.
 * Water and other works take any institution word but a river's.
 */
export function titleNamesInstitution(cls: GoldClass, titleNorm: string, core: string): boolean {
  const words =
    cls === 'water' || cls === 'other'
      ? (['education', 'health', 'market', 'government', 'religious'] as GoldClass[]).flatMap((c) => INST_NORM[c] ?? [])
      : (INST_NORM[cls] ?? []);
  if (!words.length || !core) return false;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|\\s)${esc(core)}(\\s+\\S+){0,3}?\\s+(${words.join('|')})(\\s|$)`);
  return re.test(titleNorm);
}
