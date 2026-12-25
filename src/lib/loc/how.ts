// "How we know where" (docs/LOCATE.md "What is stored and shown"): the words under a work's map that
// say how DeshMap knows the place it shows, rendered in Bangla and English from the facts the build
// stored with each place (`work_place.how`, `method`, `evidence`, `source`), never from coordinates.
// Also the basis of a pin or line (typed | matched | compound | agent | citizen | confirmed | named), which the tiles
// carry as `bs`, and the purchase sentence ("This is a purchase; it has no building site. Bought by
// X, whose office is in Y."). Pure functions; the page passes its translator.

import type { AboutMark } from '@/lib/data/about';
import type { PlaceRef } from '@/lib/data/types';
import { formatDate, formatNumber, toDigits } from '@/lib/format';
import { isPlaceTier, placeName, type AnyPlaceTier, type Lang, type Translator } from '@/lib/i18n';
import { aboutListKeys } from './about';

/**
 * How DeshMap knows a pin or a line. `named`: a road line found by the road's name in the title
 * (method 9), drawn lighter than a road the record gives (docs/DESIGN.md "Road lines").
 */
export type Basis = 'typed' | 'matched' | 'compound' | 'agent' | 'citizen' | 'confirmed' | 'named';

/**
 * The evidence codes whose basis is not "typed" (the record itself gives the coordinates or the
 * road). Everything else drawn (P1/P2) is typed: warehouse pins, coordinates DeshMap read
 * (`gps_text`), roads the record names or cites.
 */
export const BASIS_BY_EVIDENCE: Readonly<Record<string, Basis>> = {
  site_gazetteer: 'matched',
  bridge_on_map: 'matched',
  site_compound: 'compound',
  site_agent: 'agent',
  site_confirmed: 'confirmed',
  citizen_pin: 'citizen',
  road_named: 'named',
  // (method 1's renumbered codes: the code only says where to look, the road's name places it)
  road_code_renumbered: 'named',
  // (method 1 on an uncoded upazila's roads, card RD1: the same, with a number DeshMap derived)
  road_code_derived: 'named',
};

/**
 * The basis of a place: only pins and lines have one. `how` is the row's stored facts: a site that
 * two visitors confirmed carries {"confirm": {"state": "confirmed"}} (docs/LOCATE.md method 8,
 * etl/build/hooks/site_confirm.sql) and its basis is "confirmed" whatever gave it.
 */
export function basisOf(precision: number, evidence: string | null, how?: unknown): Basis | null {
  if (precision !== 1 && precision !== 2) return null;
  if (confirmedIn(how)) return 'confirmed';
  return (evidence && BASIS_BY_EVIDENCE[evidence]) || 'typed';
}

/** `how.confirm.state` is "confirmed" (how as jsonb read into an object, or its text). */
export function confirmedIn(how: unknown): boolean {
  let v = how;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return false;
    }
  }
  const confirm = v && typeof v === 'object' ? (v as { confirm?: unknown }).confirm : null;
  return !!confirm && typeof confirm === 'object' && (confirm as { state?: unknown }).state === 'confirmed';
}

/** The same rule as SQL over `work_place wp`, for the tiles (src/lib/map/server/tiles.ts). */
export const BASIS_SQL: string =
  `case when (wp.how -> 'confirm' ->> 'state') = 'confirmed' then 'confirmed' else case wp.evidence ${Object.entries(BASIS_BY_EVIDENCE)
    .map(([evidence, basis]) => `when '${evidence}' then '${basis}'`)
    .join(' ')} else 'typed' end end`;

/* ───────────────────────── the stored facts ───────────────────────── */

/** `work_place.how` of a row method 0 gave (30_place.sql). */
export interface TypedCoordsHow {
  method: 'typed_coords';
  form?: string | null;
  field?: 'title' | 'description' | null;
  pair?: number | null;
  pairs?: number | null;
  /** The pin check that kept the coordinates off the map (the row is then an area). */
  not_drawn?: string | null;
}

/** `work_place.how` of a row method 1 gave (36_locate.sql). */
export interface RoadCitedHow {
  method: 'road_cited';
  code: string;
  road_name?: string | null;
  road_type?: string | null;
  length_m?: number | null;
  /** What the ID's first five digits were checked against. */
  checked_by?: 'named_upazila' | 'named_district' | 'office_district' | null;
  prefix?: string | null;
  /** false: the road is not drawn, the row is the upazila the ID names. */
  drawn?: boolean | null;
  why_not_drawn?: string | null;
}

/**
 * `work_place.how` of a row method 1 gave for a renumbered code (36_locate.sql, bld.road_renum): the
 * title cites `code`, LGED's 2014 road map numbers the road `map_code`, `k` serials higher.
 */
export interface RoadRenumberedHow {
  method: 'road_code_renumbered';
  code: string;
  map_code: string;
  k: number;
  road_name?: string | null;
  road_type?: string | null;
  length_m?: number | null;
  checked_by?: 'named_upazila' | 'named_district' | 'office_district' | null;
  prefix?: string | null;
}

/**
 * `work_place.how` of a row method 1 gave on an uncoded upazila's road (36_locate.sql, bld.road_derived,
 * card RD1): the title cites `code`; LGED's 2014 map has no numbers there, and `map_code` is the number
 * DeshMap derived for the road (the unit's prefix, class and serial), `k` serials higher (0 or more).
 */
export interface RoadDerivedHow {
  method: 'road_code_derived';
  code: string;
  map_code: string;
  k: number;
  road_name?: string | null;
  road_type?: string | null;
  length_m?: number | null;
  checked_by?: 'named_upazila' | 'named_district' | 'office_district' | null;
  prefix?: string | null;
}

/** `work_place.how` of a row method 9 gave (52_work_road.sql): an LGED road the title names by its ends. */
export interface RoadNamedHow {
  method: 'road_named';
  road_name: string | null;
  road_type?: string | null;
  length_m?: number | null;
  /** The parts of the road's name the title holds, as LGED writes them ("Dharla bridge", "Awliarhat G.C. Rd."). */
  ends: string[];
  n_ends?: number | null;
}

/** `work_place.how` of a row method 3 gave (36_locate.sql): a named institution matched in the gazetteer. */
export interface GazetteerHow {
  method: 'gazetteer';
  tier: 'A' | 'B';
  /** The institution as the title writes it. */
  phrase: string;
  feature: {
    id: string;
    name_en: string | null;
    name_bn: string | null;
    kind: string;
    /** Where the point comes from: osm | nsdi | dghs_loc (or, on rows built before card K2, deshmap_pin | lged_edu). */
    source: string;
    year: number | null;
  };
  /** The place (an upazila, or a city corporation …) in which no other of that name and kind is known. */
  alike_place: { name_en: string; name_bn: string; tier: AnyPlaceTier } | null;
  n_alike_in_upazila: number | null;
  /** The sources that show the same place (the feature's cluster). */
  sources: string[];
  /**
   * The second, independent list that puts the same institution within 150 m (the two-list rule,
   * card K2: every such pin has one) and how far its point is from the pin; null on older rows.
   */
  second: { source: string; m: number | null } | null;
  village_in_title: boolean;
  /** For a title naming several institutions: this one's number and how many there are (each has its own row). */
  part: number | null;
  parts: number | null;
}

/** `work_place.how` of a row method 10 gave (37_compound.sql): a government compound the title names. */
export interface CompoundHow {
  method: 'compound';
  /** The compound as the title writes it. */
  phrase: string;
  compound: {
    id: string;
    /** dc_office | judge_court | jail | circuit_house | police_lines | district_hospital | uhc | upazila_parishad | medical_college | named */
    kind: string;
    name_en: string | null;
    name_bn: string | null;
    feature_id: string;
    /** Where the point comes from (osm). */
    source: string;
    /** The feature is an outline (drawn at high zoom), not only a point. */
    outline: boolean;
  };
}

/** A stretch of road in kilometres from the road's start (km 7.1 to km 7.41; a point when equal). */
export interface KmRange {
  from_km: number;
  to_km: number;
}

/**
 * `work_place.how` of a row method 6a gave (37_rhd.sql): the record's package number is a package RHD
 * draws on its own map of works (RHD GIS, layer PMP_All); the line is that drawing.
 */
export interface RhdPackageHow {
  method: 'rhd_package';
  package_no: string;
  /** The RHD road numbers the package's drawn rows carry (`N3`). */
  roads: string[];
  /** Drawn rows (stretches) of the package. */
  n_parts: number;
  division: string | null;
}

/**
 * `work_place.how` of a row method 6b gave (37_rhd.sql): the title gives an RHD road number and km;
 * the line is that km range cut out of RHD's road line, `band_m` longer at each end.
 */
export interface RhdStretchHow {
  method: 'rhd_stretch';
  road_no: string;
  road_name: string | null;
  ranges: KmRange[];
  band_m: number;
}

/**
 * `work_place.how` of a row method 11 gave (37_lgcrrp.sql, card LG1): a scheme of the record's own
 * package in LGED's urban programme (LGCRRP); the line (or the point, `drawing` 'marker') is the one
 * the town's engineer drew on the programme's website, which DeshMap copied on `copied` before the
 * site closes (31 Dec 2026). Every such row passed the three-part check: marked correct by the engineer, the whole
 * drawing inside the upazila it is listed under, and (`length` 'agrees') a drawn length close to the
 * stated one.
 */
export interface LgcrrpSchemeHow {
  method: 'lgcrrp_scheme';
  scheme_id: number;
  scheme_name: string | null;
  /** The town (pourashava or city corporation) as the site names it. */
  town: string;
  package_no: string;
  sector: string | null;
  drawing: 'line' | 'marker';
  stated_m: number | null;
  drawn_m: number | null;
  /** 'agrees': drawn 0.8 to 1.25 times the stated length; 'not_stated': nothing to compare. */
  length: 'agrees' | 'not_stated';
  /** The photo signal (etl.lgcrrp_photo_tier): A a photo within 100 m, B no photo position, C 100-500 m, D farther. */
  photo_tier: 'A' | 'B' | 'C' | 'D';
  /** Metres from the drawing to the engineer's nearest photo position; null with none. */
  photo_m: number | null;
  /** The schemes the package lists in the programme, and how many of them are drawn for this work. */
  parts: number | null;
  parts_drawn: number | null;
  /** The day DeshMap copied the drawing (YYYY-MM-DD). */
  copied: string;
}

/** Any other method's facts (4-8 add theirs); kept so the page can ignore what it cannot say yet. */
export interface OtherHow {
  method: string;
  [key: string]: unknown;
}

export type LocHow =
  | TypedCoordsHow
  | RoadCitedHow
  | RoadRenumberedHow
  | RoadDerivedHow
  | RoadNamedHow
  | GazetteerHow
  | CompoundHow
  | RhdPackageHow
  | RhdStretchHow
  | LgcrrpSchemeHow
  | OtherHow;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const secondOf = (v: unknown): { source: string; m: number | null } | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const source = str(o.source);
  return source ? { source, m: num(o.m) } : null;
};

/** Reads `work_place.how` (jsonb, or its text) into a known shape; null when it is not one. */
export function parseHow(value: unknown): LocHow | null {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const method = str(o.method);
  if (!method) return null;
  if (method === 'typed_coords') {
    const field = o.field === 'title' || o.field === 'description' ? o.field : null;
    return { method, form: str(o.form), field, pair: num(o.pair), pairs: num(o.pairs), not_drawn: str(o.not_drawn) };
  }
  if (method === 'road_cited') {
    const code = str(o.code);
    if (!code || !/^\d{9}$/.test(code)) return null;
    const checked = o.checked_by === 'named_upazila' || o.checked_by === 'named_district' || o.checked_by === 'office_district' ? o.checked_by : null;
    return {
      method,
      code,
      road_name: str(o.road_name),
      road_type: str(o.road_type),
      length_m: num(o.length_m),
      checked_by: checked,
      prefix: str(o.prefix),
      drawn: typeof o.drawn === 'boolean' ? o.drawn : null,
      why_not_drawn: str(o.why_not_drawn),
    };
  }
  if (method === 'road_code_renumbered') {
    const code = str(o.code);
    const mapCode = str(o.map_code);
    const k = num(o.k);
    if (!code || !mapCode || !/^\d{9}$/.test(code) || !/^\d{9}$/.test(mapCode) || k == null || k < 1) return null;
    const checked = o.checked_by === 'named_upazila' || o.checked_by === 'named_district' || o.checked_by === 'office_district' ? o.checked_by : null;
    return {
      method,
      code,
      map_code: mapCode,
      k,
      road_name: str(o.road_name),
      road_type: str(o.road_type),
      length_m: num(o.length_m),
      checked_by: checked,
      prefix: str(o.prefix),
    };
  }
  if (method === 'road_code_derived') {
    const code = str(o.code);
    const mapCode = str(o.map_code);
    const k = num(o.k);
    if (!code || !mapCode || !/^\d{9}$/.test(code) || !/^\d{9}$/.test(mapCode) || k == null || k < 0) return null;
    const checked = o.checked_by === 'named_upazila' || o.checked_by === 'named_district' || o.checked_by === 'office_district' ? o.checked_by : null;
    return {
      method,
      code,
      map_code: mapCode,
      k,
      road_name: str(o.road_name),
      road_type: str(o.road_type),
      length_m: num(o.length_m),
      checked_by: checked,
      prefix: str(o.prefix),
    };
  }
  if (method === 'road_named') {
    return {
      method,
      road_name: str(o.road_name),
      road_type: str(o.road_type),
      length_m: num(o.length_m),
      ends: Array.isArray(o.ends) ? o.ends.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [],
      n_ends: num(o.n_ends),
    };
  }
  if (method === 'gazetteer') {
    const f = o.feature && typeof o.feature === 'object' && !Array.isArray(o.feature) ? (o.feature as Record<string, unknown>) : null;
    const phrase = str(o.phrase);
    const tier = o.tier === 'A' || o.tier === 'B' ? o.tier : null;
    if (!f || !phrase || !tier || !str(f.id) || !str(f.kind) || !str(f.source)) return null;
    const ap = o.alike_place && typeof o.alike_place === 'object' ? (o.alike_place as Record<string, unknown>) : null;
    return {
      method,
      tier,
      phrase,
      feature: {
        id: str(f.id)!,
        name_en: str(f.name_en),
        name_bn: str(f.name_bn),
        kind: str(f.kind)!,
        source: str(f.source)!,
        year: num(f.year),
      },
      // (rows built before 12 Dec 2026 carry no tier: their place was always an upazila)
      alike_place: ap && str(ap.name_en) && str(ap.name_bn)
        ? { name_en: str(ap.name_en)!, name_bn: str(ap.name_bn)!, tier: isPlaceTier(ap.tier) ? ap.tier : 'upazila' }
        : null,
      n_alike_in_upazila: num(o.n_alike_in_upazila),
      sources: Array.isArray(o.sources) ? o.sources.filter((x): x is string => typeof x === 'string') : [],
      second: secondOf(o.second),
      village_in_title: o.village_in_title === true,
      part: num(o.part),
      parts: num(o.parts),
    };
  }
  if (method === 'compound') {
    const c = o.compound && typeof o.compound === 'object' && !Array.isArray(o.compound) ? (o.compound as Record<string, unknown>) : null;
    const phrase = str(o.phrase);
    if (!c || !phrase || !str(c.id) || !str(c.kind) || !str(c.feature_id) || !str(c.source)) return null;
    return {
      method,
      phrase,
      compound: {
        id: str(c.id)!,
        kind: str(c.kind)!,
        name_en: str(c.name_en),
        name_bn: str(c.name_bn),
        feature_id: str(c.feature_id)!,
        source: str(c.source)!,
        outline: c.outline === true,
      },
    };
  }
  if (method === 'rhd_package') {
    const pkg = str(o.package_no);
    const n = num(o.n_parts);
    if (!pkg || n == null || n < 1) return null;
    return {
      method,
      package_no: pkg,
      roads: Array.isArray(o.roads) ? o.roads.filter((x): x is string => typeof x === 'string' && RHD_ROAD.test(x)) : [],
      n_parts: n,
      division: str(o.division),
    };
  }
  if (method === 'rhd_stretch') {
    const road = str(o.road_no);
    const band = num(o.band_m);
    const ranges = Array.isArray(o.ranges) ? o.ranges.map(kmRange) : [];
    if (!road || !RHD_ROAD.test(road) || band == null || ranges.length === 0 || ranges.some((r) => r == null)) return null;
    return { method, road_no: road, road_name: str(o.road_name), ranges: ranges as KmRange[], band_m: band };
  }
  if (method === 'lgcrrp_scheme') {
    const pkg = str(o.package_no);
    const town = str(o.town);
    const id = num(o.scheme_id);
    const drawing = o.drawing === 'line' || o.drawing === 'marker' ? o.drawing : null;
    const tier = o.photo_tier === 'A' || o.photo_tier === 'B' || o.photo_tier === 'C' || o.photo_tier === 'D' ? o.photo_tier : null;
    const copied = typeof o.copied === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.copied) ? o.copied : null;
    if (!pkg || !town || id == null || !drawing || !tier || !copied) return null;
    const stated = num(o.stated_m);
    const drawn = num(o.drawn_m);
    // (a length is said to agree only with both figures to show)
    const agrees = o.length === 'agrees' && stated != null && drawn != null;
    return {
      method,
      scheme_id: id,
      scheme_name: str(o.scheme_name),
      town,
      package_no: pkg,
      sector: str(o.sector),
      drawing,
      stated_m: stated,
      drawn_m: drawn,
      length: agrees ? 'agrees' : 'not_stated',
      photo_tier: tier,
      photo_m: tier === 'B' ? null : num(o.photo_m),
      parts: num(o.parts),
      parts_drawn: num(o.parts_drawn),
      copied,
    };
  }
  return { ...o, method };
}

const RHD_ROAD = /^[NRZ][1-9]\d{0,3}$/;
const kmRange = (v: unknown): KmRange | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const from = num(o.from_km);
  const to = num(o.to_km);
  return from != null && to != null && from >= 0 && from <= to ? { from_km: from, to_km: to } : null;
};

/** "7.1–7.41, 12": km ranges (at most three decimals; a point once) in the page's digits. */
export function kmText(ranges: readonly KmRange[], lang: Lang): string {
  const km = (v: number) => toDigits(String(Math.round(v * 1000) / 1000), lang);
  return ranges.map((r) => (r.from_km === r.to_km ? km(r.from_km) : `${km(r.from_km)}–${km(r.to_km)}`)).join(', ');
}

/** `work_place.stretch_m` (int4range, as its JSON text "[100,2200)") → [100, 2199] metres; null otherwise. */
export function parseStretch(v: unknown): [number, number] | null {
  const m = typeof v === 'string' ? /^([[(])(\d+),(\d+)([\])])$/.exec(v) : null;
  if (!m) return null;
  const from = Number(m[2]) + (m[1] === '(' ? 1 : 0);
  const to = Number(m[3]) - (m[4] === ')' ? 1 : 0);
  return from <= to ? [from, to] : null;
}

/* ───────────────────────── the words ───────────────────────── */

/** What the page knows about one place of a work, for its "how we know" line. */
export interface HowPlace {
  precision: number;
  evidence: string | null;
  source: string | null;
  method: string | null;
  how: LocHow | null;
  roadCode: string | null;
  place: PlaceRef | null;
}

const PIN_CHECKS = [
  'shared_point', 'point_on_place_centre', 'point_far_from_named_place', 'point_far_from_named_upazila', 'point_far_from_named_pourashava',
  'point_refused_in_work', 'coarse_point',
] as const;
type PinCheck = (typeof PIN_CHECKS)[number];
const isPinCheck = (v: string | null | undefined): v is PinCheck => !!v && (PIN_CHECKS as readonly string[]).includes(v);

const ROAD_NAME_CHECK = ['road_name_differs', 'road_name_unchecked'] as const;
type RoadNameCheck = (typeof ROAD_NAME_CHECK)[number];
const isRoadNameCheck = (v: string | null | undefined): v is RoadNameCheck => !!v && (ROAD_NAME_CHECK as readonly string[]).includes(v);

const ROAD_WHY = ['not_in_map', 'road_network', 'road_far_from_named_upazila', 'road_code_scattered_outside_upazila'] as const;
type RoadWhy = (typeof ROAD_WHY)[number];
const isRoadWhy = (v: string | null | undefined): v is RoadWhy => !!v && (ROAD_WHY as readonly string[]).includes(v);

/**
 * The sentence for one place, or null when DeshMap has nothing to add to the map's own caption
 * (an area read from the record's text, a place of the office).
 */
export function howLine(p: HowPlace, lang: Lang, t: Translator): string | null {
  const how = p.how;
  if (p.source === 'citizen' || p.evidence === 'citizen_pin') return t('loc.how.citizen');
  // a pin or line two visitors said is wrong, taken off the map by the build (method 8)
  if (p.evidence === 'site_disputed') return t('loc.how.hidden');

  if (how?.method === 'typed_coords') {
    const h = how as TypedCoordsHow;
    if (p.precision === 1) return t(h.field === 'description' ? 'loc.how.typed.description' : 'loc.how.typed.title');
    const why = isPinCheck(h.not_drawn) ? h.not_drawn : isPinCheck(p.evidence) ? p.evidence : null;
    return why ? t('loc.how.typed.notDrawn', { why: t(`loc.how.typed.why.${why}`) }) : null;
  }

  if (how?.method === 'road_cited') {
    const h = how as RoadCitedHow;
    const place = p.place ? placeName(p.place, lang, lang === 'bn' ? 'of' : 'plain') : null;
    if (p.precision === 2) {
      const first = h.road_name ? t('loc.how.road.cited', { code: h.code, road: h.road_name }) : t('loc.how.road.citedNoName', { code: h.code });
      if (!place) return first;
      return `${first} ${t(h.checked_by === 'named_upazila' ? 'loc.how.road.prefixNamed' : 'loc.how.road.prefix', { place })}`;
    }
    if (place && isRoadWhy(h.why_not_drawn)) {
      return t('loc.how.road.upazila', { code: h.code, why: t(`loc.how.road.why.${h.why_not_drawn}`), place });
    }
    return null;
  }

  if (how?.method === 'road_code_renumbered' && p.precision === 2) {
    const h = parseHow(how);
    if (h?.method !== 'road_code_renumbered') return null;
    const r = h as RoadRenumberedHow;
    const road = r.road_name?.replace(/[\s.]+$/, '');
    if (!road) return null;
    return t('loc.how.road.renumbered', { code: r.code, map: r.map_code, k: toDigits(r.k, lang), road });
  }

  if (how?.method === 'road_code_derived' && p.precision === 2) {
    const h = parseHow(how);
    if (h?.method !== 'road_code_derived') return null;
    const d = h as RoadDerivedHow;
    const road = d.road_name?.replace(/[\s.]+$/, '');
    if (!road) return null;
    // (the derived number is never said: it is DeshMap's reading, not LGED's)
    return t('loc.how.road.derived', { code: d.code, road });
  }

  if (how?.method === 'road_named' && p.precision === 2) {
    const h = how as RoadNamedHow;
    const place = p.place ? placeName(p.place, lang, lang === 'bn' ? 'of' : 'plain') : null;
    // (LGED's names often end in "Rd.": the sentence's own full stop follows)
    const road = h.road_name?.replace(/[\s.]+$/, '');
    if (!road || !place) return null;
    // (52_work_road.sql keeps only links of two ends or more; a row without them still says its road)
    return h.ends.length >= 2
      ? t('loc.how.road.named', { ends: andList(h.ends, t), road, place })
      : t('loc.how.road.namedNoEnds', { road, place });
  }

  // method 6 (card K7): RHD's own lines, credited to RHD (they stay out of the open files)
  if (how?.method === 'rhd_package' && p.precision === 2) {
    const h = parseHow(how);
    if (h?.method !== 'rhd_package') return null;
    const r = h as RhdPackageHow;
    return r.roads.length === 1
      ? t('loc.how.rhd.package', { pkg: r.package_no, road: r.roads[0] })
      : t('loc.how.rhd.packageNoRoad', { pkg: r.package_no });
  }
  if (how?.method === 'rhd_stretch' && p.precision === 2) {
    const h = parseHow(how);
    if (h?.method !== 'rhd_stretch') return null;
    const r = h as RhdStretchHow;
    return t('loc.how.rhd.stretch', { road: r.road_no, km: kmText(r.ranges, lang), band: toDigits(r.band_m, lang) });
  }

  // method 11 (card LG1): the town engineer's own drawing in LGED's urban programme, copied before
  // the programme's website closes on 31 Dec 2026 (so no link: the source and the day of the copy are named)
  if (how?.method === 'lgcrrp_scheme' && (p.precision === 1 || p.precision === 2)) {
    const h = parseHow(how);
    return h?.method === 'lgcrrp_scheme' ? lgcrrpLine(h as LgcrrpSchemeHow, p, lang, t) : null;
  }

  if (how?.method === 'gazetteer') {
    const g = p.precision === 1 ? parseHow(how) : null;
    return g?.method === 'gazetteer' ? gazetteerLine(g as GazetteerHow, lang, t) : null;
  }
  if (how?.method === 'compound') {
    const c = p.precision === 1 ? parseHow(how) : null;
    return c?.method === 'compound' ? compoundLine(c as CompoundHow, lang, t) : null;
  }
  // method 7: two separate agent readings chose the same candidate (37_loc_agent.sql)
  if (how?.method === 'agent_site' && p.precision === 1) {
    const f = (how as OtherHow).feature as { name_en?: unknown; name_bn?: unknown; source_title?: unknown } | undefined;
    const name = lang === 'bn' ? str(f?.name_bn) ?? str(f?.name_en) : str(f?.name_en) ?? str(f?.name_bn);
    const source = str(f?.source_title);
    return name && source ? t('loc.how.agent.site', { name, source }) : t('loc.how.agent.siteNoName');
  }

  // the warehouse's own readings
  if (p.precision === 1 && (p.evidence === 'gps_confirmed' || p.evidence === 'gps_only' || p.evidence === 'pin_union_from_text')) {
    return t('loc.how.typed.record');
  }
  if (p.precision === 2 && p.roadCode && /^\d{9}$/.test(p.roadCode)) return t('loc.how.road.record', { code: p.roadCode });
  // a road the record names whose line in LGED's map is another road, or has no name (30_place.sql)
  if (p.roadCode && /^\d{9}$/.test(p.roadCode) && isRoadNameCheck(p.evidence)) {
    return t(`loc.how.road.notDrawn.${p.evidence}`, { code: p.roadCode });
  }
  if (isPinCheck(p.evidence)) return t('loc.how.typed.notDrawn', { why: t(`loc.how.typed.why.${p.evidence}`) });
  return null;
}

/** "A and B", "A, B and C" ("ক ও খ"): the ends a title names. */
function andList(items: readonly string[], t: Translator): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${t('loc.how.road.and')} ${items[items.length - 1]}`;
}

const GZ_KINDS = [
  'school', 'school_primary', 'school_secondary', 'school_college', 'college', 'medical_college', 'madrasa', 'mosque', 'eidgah',
  'graveyard', 'temple', 'church', 'pagoda', 'place_of_worship', 'market', 'growth_centre', 'ghat', 'uhc', 'community_clinic', 'fwc',
  'hospital', 'clinic', 'up_office', 'upazila_complex', 'townhall', 'govt_office', 'cyclone_shelter',
] as const;
type GzKind = (typeof GZ_KINDS)[number] | 'other';
const GZ_SOURCES = ['osm', 'nsdi', 'dghs_loc', 'deshmap_pin', 'lged_edu'] as const;
/** The lists that can be the second witness of a pin (etl.m3_point_list). */
const GZ_LISTS = ['osm', 'nsdi', 'dghs_loc'] as const;
type GzList = (typeof GZ_LISTS)[number];
const isGzList = (v: string): v is GzList => (GZ_LISTS as readonly string[]).includes(v);
type GzSource = (typeof GZ_SOURCES)[number] | 'other';
const isGzKind = (v: string): v is (typeof GZ_KINDS)[number] => (GZ_KINDS as readonly string[]).includes(v);
const isGzSource = (v: string): v is (typeof GZ_SOURCES)[number] => (GZ_SOURCES as readonly string[]).includes(v);

/**
 * A matched pin (method 3): the name the title gives, the entry it was matched to (its name in the
 * page's language when the source has one), where that entry comes from, and that it is the only
 * one of its name and kind in the upazila; a second line when another source shows the same place
 * or the title names the entry's village.
 */
function gazetteerLine(h: GazetteerHow, lang: Lang, t: Translator): string {
  const name = (lang === 'bn' ? h.feature.name_bn ?? h.feature.name_en : h.feature.name_en ?? h.feature.name_bn) ?? h.phrase;
  const kindKey: GzKind = isGzKind(h.feature.kind) ? h.feature.kind : 'other';
  const kind = t(`loc.kind.${kindKey}`);
  const source: GzSource = isGzSource(h.feature.source) ? h.feature.source : 'other';
  const place = h.alike_place
    ? placeName({ tier: h.alike_place.tier, nameBn: h.alike_place.name_bn, nameEn: h.alike_place.name_en }, lang, 'in')
    : null;
  // (9,144 of the survey's 26,827 rows carry no date: then no year is said)
  const survey = h.feature.year != null
    ? t('loc.how.matched.survey', { year: toDigits(h.feature.year, lang) })
    : t('loc.how.matched.surveyNoYear');
  const first = t(place ? `loc.how.matched.${source}` : `loc.how.matched.${source}NoPlace`, { phrase: h.phrase, name, kind, place: place ?? '', survey });
  const second = h.second && isGzList(h.second.source) && h.second.source !== h.feature.source ? h.second : null;
  const more = second
    ? t(second.m != null ? 'loc.how.matched.also' : 'loc.how.matched.alsoNoDistance', {
        list: t(`loc.how.matched.list.${second.source as GzList}`),
        m: second.m != null ? toDigits(second.m, lang) : '',
      })
    : h.sources.filter((s) => s !== h.feature.source && isGzSource(s)).length > 0
    ? t('loc.how.matched.second')
    : h.village_in_title
      ? t('loc.how.matched.village')
      : null;
  return more ? `${first} ${more}` : first;
}

/**
 * A scheme drawing (method 11): who drew it and where, when DeshMap copied it, the three checks
 * (the length only when the scheme states one), how far the engineer's nearest photo was taken, and
 * when the package has schemes not drawn here, how many. A scheme name runs to several hundred
 * letters on some packages: the sentence keeps about 140.
 */
function lgcrrpLine(h: LgcrrpSchemeHow, p: HowPlace, lang: Lang, t: Translator): string {
  const scheme = h.scheme_name ? shorten(h.scheme_name, 140) : null;
  const first = t(`loc.how.lgcrrp.${h.drawing}${scheme ? '' : 'NoName'}`, { scheme: scheme ?? '', pkg: h.package_no, town: h.town });
  const copied = t('loc.how.lgcrrp.copied', { date: formatDate(h.copied, lang) });
  // (a line's row is listed under the upazila that holds all of it, a point's under the union or
  // pourashava that holds it: either way "it lies inside" the place named is literally true)
  const area = p.place ? placeName(p.place, lang, lang === 'bn' ? 'of' : 'plain') : t('loc.how.lgcrrp.workUpazila');
  const checks = h.length === 'agrees' && h.stated_m != null && h.drawn_m != null
    ? t('loc.how.lgcrrp.checks', { place: area, drawn: formatNumber(h.drawn_m, lang), stated: formatNumber(h.stated_m, lang) })
    : t('loc.how.lgcrrp.checksNoLength', { place: area });
  const photo = h.photo_m == null
    ? t('loc.how.lgcrrp.photoNone')
    : h.photo_m < PHOTO_ON_M
      ? t('loc.how.lgcrrp.photoOn')
      : t(h.photo_tier === 'A' ? 'loc.how.lgcrrp.photoNear' : 'loc.how.lgcrrp.photoFar', { m: formatNumber(h.photo_m, lang) });
  const parts = h.parts != null && h.parts_drawn != null && h.parts_drawn >= 1 && h.parts_drawn < h.parts
    ? ` ${t('loc.how.lgcrrp.parts', { n: formatNumber(h.parts, lang), m: formatNumber(h.parts_drawn, lang) })}`
    : '';
  return `${first} ${copied} ${checks} ${photo}${parts}`;
}

/** Closer than this, a photo position is "on" the drawing: metres are noise at that distance. */
const PHOTO_ON_M = 10;

/** At most n letters, cut at a word, with an ellipsis. */
function shorten(text: string, n: number): string {
  const s = text.replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const space = cut.lastIndexOf(' ');
  return `${(space > n / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.(-]+$/, '')}…`;
}

const COMPOUND_KINDS = [
  'dc_office', 'judge_court', 'jail', 'circuit_house', 'police_lines', 'district_hospital', 'uhc', 'upazila_parishad', 'medical_college',
  'named',
] as const;
type CompoundKind = (typeof COMPOUND_KINDS)[number];
const isCompoundKind = (v: string): v is CompoundKind => (COMPOUND_KINDS as readonly string[]).includes(v);

/**
 * A compound pin (method 10): the name the title gives, the compound it was matched to (its name in
 * the page's language when known), and that it is the only one of its kind the open map has in the
 * district (upazila); the pin is anywhere inside the compound, so the sentence says so.
 */
function compoundLine(h: CompoundHow, lang: Lang, t: Translator): string {
  const name = (lang === 'bn' ? h.compound.name_bn ?? h.compound.name_en : h.compound.name_en ?? h.compound.name_bn) ?? h.phrase;
  const kind = isCompoundKind(h.compound.kind) ? h.compound.kind : 'named';
  const key = h.compound.source === 'osm' ? 'osm' : 'other';
  return t(`loc.how.compound.${key}`, { phrase: h.phrase, name, kind: t(`loc.compoundKind.${kind}`) });
}

/**
 * The lines for all of a work's places, each sentence once, in the order of the places. Several
 * pins from coordinates typed in the record (DeshMap's and the warehouse's) are one line ("the
 * record gives the coordinates of 4 places").
 */
export function howLines(places: readonly HowPlace[], lang: Lang, t: Translator): string[] {
  const typedPins = places.filter(isTypedPin);
  const out: string[] = [];
  const add = (line: string | null) => {
    if (line && !out.includes(line)) out.push(line);
  };
  for (const p of places) {
    if (typedPins.length > 1 && isTypedPin(p)) {
      add(t('loc.how.typed.many', { n: typedPins.length }));
      continue;
    }
    add(howLine(p, lang, t));
    // a title naming several institutions: each part's line names its own, and this says there are more
    const parts = matchedParts(p);
    if (parts) add(t('loc.how.matched.parts', { n: parts }));
  }
  return out;
}

/** How many institutions the title of a matched pin names, when more than one. */
function matchedParts(p: HowPlace): number | null {
  if (p.precision !== 1 || p.how?.method !== 'gazetteer') return null;
  const g = parseHow(p.how);
  const n = g?.method === 'gazetteer' ? (g as GazetteerHow).parts : null;
  return n != null && n > 1 ? n : null;
}

const WAREHOUSE_TYPED = new Set(['gps_confirmed', 'gps_only', 'pin_union_from_text']);
/** A pin from coordinates typed in the record, read by DeshMap (method 0) or by the warehouse. */
function isTypedPin(p: HowPlace): boolean {
  return p.precision === 1 && (p.how?.method === 'typed_coords' || (!!p.evidence && WAREHOUSE_TYPED.has(p.evidence) && p.source !== 'citizen'));
}

/** The purchase sentences: no building site; who bought it and where that office is. */
export function purchaseLines(office: { name: string } | null, officePlace: PlaceRef | null, lang: Lang, t: Translator): string[] {
  const lines = [t('loc.purchase.none')];
  if (office?.name) {
    lines.push(
      officePlace
        ? t('loc.purchase.boughtIn', { office: office.name, place: placeName(officePlace, lang, 'in') })
        : t('loc.purchase.bought', { office: office.name }),
    );
  }
  return lines;
}

/* ───────────────────────── about here ───────────────────────── */

/** What the words need of an "about here" marker (src/lib/data/about.ts). Its point is never read here. */
export type AboutRow = Pick<AboutMark, 'list' | 'nameEn' | 'nameBn' | 'kind'>;

/** What kind of institution the list says it is ("primary school"); null when it does not say. */
export function aboutKind(row: Pick<AboutRow, 'kind'>, t: Translator): string | null {
  return row.kind && isGzKind(row.kind) ? t(`loc.kind.${row.kind}`) : null;
}

/** The institution's name as its list gives it, in the page's language when the list has it; else its kind. */
export function aboutName(row: Omit<AboutRow, 'list'>, lang: Lang, t: Translator): string {
  return (lang === 'bn' ? row.nameBn ?? row.nameEn : row.nameEn ?? row.nameBn) ?? aboutKind(row, t) ?? t('loc.kind.other');
}

/** "primary school · Rampur · Sadar": the kind and the union and upazila it lies in, in the page's language. */
export function aboutDetails(
  row: Pick<AboutMark, 'kind' | 'unionName' | 'unionNameBn' | 'upazilaName' | 'upazilaNameBn'>,
  lang: Lang,
  t: Translator,
): string {
  const own = (en: string | null, bn: string | null) => (lang === 'bn' ? bn ?? en : en ?? bn);
  const places = new Set([own(row.unionName, row.unionNameBn), own(row.upazilaName, row.upazilaNameBn)]);
  return [aboutKind(row, t), ...places].filter(Boolean).join(' · ');
}

/** "The work is at …. … shows the institution here.": the marker's own block. */
export function aboutLead(row: AboutRow, lang: Lang, t: Translator): string {
  const list = t(aboutListKeys(row.list)!.long);
  // the list's name opens a sentence here ("The health directorate's list …")
  return t('loc.about.lead', { name: aboutName(row, lang, t), list: list.charAt(0).toUpperCase() + list.slice(1) });
}

/**
 * "How we know where" for a marker: how the institution was chosen, and why the mark is not a pin.
 * `marked` false where no mark is drawn (the story): the words then speak of none.
 */
export function aboutLine(row: AboutRow, lang: Lang, t: Translator, marked = true): string {
  return t(marked ? 'loc.about.how' : 'loc.about.howNoMark', { name: aboutName(row, lang, t), list: t(aboutListKeys(row.list)!.long) });
}
