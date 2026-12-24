// Shapes the data layer returns. Plain JSON (strings, numbers, booleans, null): the same objects go
// from a server component to a client component and out of /api/feed unchanged. Ids of bigint
// columns are decimal strings (that is how the database client returns bigint); amounts are strings
// too (`numeric`), and src/lib/format reads them.

import type { AnyPlaceTier, Precision, StageKey, ValueKind, WorkType } from '../i18n/glossary';
import type { FeedFilters } from './filters';
import type { FeedSectionKey } from './sections';

/** A place as a card or a link needs it. */
/** A plan that is not coming work any more (`work.plan_stale`): an e-GP plan with no tender seen, or a council's line. */
export type PlanStale = true | 'council';

export interface PlaceRef {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  slug: string;
}

/** Everything a work card shows (docs/SPEC.md §2, docs/DESIGN.md "Cards"). */
export interface WorkCardData {
  workId: string;
  /** The work's public address: `/w/<recordId>`. */
  recordId: string;
  headlineBn: string | null;
  headlineEn: string | null;
  /** The source's own title (English, or Bangla for council works), for under the headline. */
  title: string | null;
  workType: WorkType;
  /** The chip: a stage, or overdue / completion_unpublished where true. */
  stage: StageKey;
  valueTaka: string | null;
  valueKind: ValueKind | null;
  /** The one date that matters at this stage (src/lib/data/key-date.ts). ISO date or timestamp. */
  keyDate: string | null;
  /**
   * Planned, but its plan is more than two fiscal years old and no tender was ever seen
   * (`work.plan_stale`); 'council' for a council's line that is years old or past its own end with
   * no status (no tender is expected there: "no later news").
   */
  planStale?: PlanStale;
  /** The place shown on the card and how precisely the work is known to be there; null = not placed. */
  place: PlaceRef | null;
  precision: Precision;
  firm: { firmId: string; name: string } | null;
  office: { officeId: string; name: string } | null;
}

/** One page of a list, and where the next one starts (null at the end). */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  /** The list goes on, but no deeper for anyone (src/lib/data/cursor-seal.ts): narrow it to see more. */
  ended?: true;
}

/** A GeoJSON geometry as PostGIS writes it (ST_AsGeoJSON). */
export interface GeoJsonGeometry {
  type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon' | 'GeometryCollection';
  coordinates?: unknown;
  geometries?: GeoJsonGeometry[];
}

/* ───────────── a place's feed (src/lib/data/works.ts getPlaceFeed) ───────────── */

export interface FeedPlace extends PlaceRef {
  parentId: string | null;
  districtId: string | null;
}

export interface FeedSection {
  key: FeedSectionKey;
  /** For "also somewhere in …": the place meant. */
  place: PlaceRef | null;
  items: WorkCardData[];
  nextCursor: string | null;
  /** How many works the section holds, when that is cheap to know; `totalCapped` = "more than total". */
  total: number | null;
  totalCapped: boolean;
}

export interface PlaceFeed {
  place: FeedPlace;
  sections: FeedSection[];
  filters: FeedFilters;
  /** The fiscal year "planned this year" means, "2026-27". */
  fiscalYear: string;
}

