// DeshMap's data layer: every read of `pub` by the app goes through here (docs/ARCHITECTURE.md
// "Data layer"). Server only. Typed results, parameterised SQL, keyset pagination.
//
// The isomorphic parts (types, filters, cursors, sections, the key-date rule) can also be imported
// from their own files in client code: ./types, ./filters, ./cursor, ./sections, ./key-date.

import 'server-only';

export * from './types';
export * from './filters';
export * from './cursor';
export * from './sections';
export * from './key-date';
export { getPlaceFeed, getFeedPage, getWork, getWorksByFirm, getWorksByOffice, workIdOfRecord } from './works';
export type { FeedOptions, FeedPlace, FeedSection, PlaceFeed, WorkFull, WorkIndicator, WorkPlace, WorkRecord } from './works';
export {
  getPlace,
  getPlaceBySlug,
  resolvePlace,
  getPlaceAncestors,
  getPlaceChildren,
  getPlaceSummary,
  getPlaceStats,
  getTopFirms,
  getTopOffices,
  getPlaceOutline,
} from './places';
export type { ChildPlace, PlaceDetail, PlaceSummary, StatRow, TopParty } from './places';
export { getFirm, getFirmStats } from './firms';
export type { Debarment, FirmDetail, FirmStats, FirmYear } from './firms';
export { getOffice, getOfficeStats } from './offices';
export type { OfficeDetail, OfficeStats } from './offices';
export { search, toTsQuery } from './search';
export type { NamedHit, PlaceHit, SearchResults } from './search';
export { pubBuiltAt } from './memo';
