// What the OCDS builder reads (one work with its member records, places, office and firms — plain
// data, as ./source.ts reads it from `pub`) and the shape of what it writes (OCDS 1.1 releases and
// packages, the parts DeshMap fills).

import type { AnyPlaceTier, Precision, RecordKind } from '../i18n/glossary';
import type { GeoJsonGeometry } from '../data/types';

/* ───────────── input ───────────── */

/** One source record (`pub.record`). Dates as the database gives them: ISO timestamps, or "YYYY-MM-DD". */
export interface OcdsRecord {
  recordId: string;
  kind: RecordKind;
  /** The e-GP tender number (tenders, and the contracts and plans that name one). */
  tenderId: string | null;
  sourceUrl: string | null;
  titleEn: string | null;
  titleBn: string | null;
  description: string | null;
  officeId: string | null;
  procurementNature: string | null;
  procurementMethod: string | null;
  fundingSource: string | null;
  projectCode: string | null;
  projectName: string | null;
  valueTaka: string | null;
  publishedAt: string | null;
  closesAt: string | null;
  signedAt: string | null;
  plannedStart: string | null;
  plannedCompletion: string | null;
  actualEnd: string | null;
  status: string | null;
  firmId: string | null;
  nBids: number | null;
  officialName: string | null;
  officialDesignation: string | null;
  officialPhone: string | null;
  officialEmail: string | null;
  officeAddress: string | null;
  detail: Record<string, unknown>;
  syncedAt: string | null;
}

export interface OcdsPlace {
  placeId: string;
  tier: AnyPlaceTier;
  nameEn: string;
  nameBn: string;
  /** The district it lies in (null for a district, a division or the country). */
  districtNameEn: string | null;
}

/** One `pub.work_place` row. Geometry only for P1 (point) and P2 (road line). */
export interface OcdsWorkPlace {
  seq: number;
  precision: Precision;
  place: OcdsPlace | null;
  geometry: GeoJsonGeometry | null;
  roadCode: string | null;
}

export interface OcdsOffice {
  officeId: string;
  name: string;
  address: string | null;
  districtNameEn: string | null;
}

export interface OcdsFirm {
  firmId: string;
  name: string;
  address: string | null;
}

export interface OcdsWork {
  workId: string;
  titleEn: string | null;
  titleBn: string | null;
  workType: string | null;
  /** `work.stage` as built: planned, tender_open, tender_closed, under_way, completed, cancelled. */
  stage: string;
  overdue: boolean;
  statusPublished: boolean;
  /** `work.plan_stale`: planned more than two fiscal years ago and no tender seen. */
  planStale?: boolean;
  estimateTaka: string | null;
  plannedCompletion: string | null;
  officeId: string | null;
  records: OcdsRecord[];
  places: OcdsWorkPlace[];
  offices: Record<string, OcdsOffice>;
  firms: Record<string, OcdsFirm>;
}

/* ───────────── output (OCDS 1.1; only the fields DeshMap fills) ───────────── */

export interface OcdsValue {
  amount: number;
  /**
   * Taka; another ISO 4217 code only for an award printed in that currency (round 2, R1: US
   * dollars; independent check of R1: euros, yen … as printed, never converted).
   */
  currency: string;
}

export interface OcdsPeriod {
  startDate?: string;
  endDate?: string;
}

export interface OcdsDocument {
  id: string;
  documentType: string;
  title: string;
  url: string;
  datePublished?: string;
  format: 'text/html';
  language: string;
}

export interface OcdsLocation {
  description: string;
  geometry?: { type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString'; coordinates: unknown[] };
  gazetteer?: { scheme: string; identifiers: string[] };
}

export interface OcdsItem {
  id: string;
  description?: string;
  classification?: { scheme: string; id: string; description: string };
  quantity?: number;
  unit?: { name: string };
  deliveryLocation?: OcdsLocation;
}

export interface OcdsOrganizationRef {
  id: string;
  name: string;
}

export interface OcdsParty extends OcdsOrganizationRef {
  address?: { streetAddress?: string; region?: string; countryName?: string };
  contactPoint?: { name?: string; email?: string; telephone?: string };
  roles: string[];
}

export interface OcdsMilestone {
  id: string;
  title: string;
  type: string;
  description?: string;
  dueDate?: string;
  dateMet?: string;
  status?: 'scheduled' | 'met' | 'notMet';
}

export interface OcdsAward {
  id: string;
  title?: string;
  status: 'active';
  date?: string;
  value?: OcdsValue;
  suppliers?: OcdsOrganizationRef[];
  contractPeriod?: OcdsPeriod;
}

export interface OcdsContract {
  id: string;
  awardID: string;
  title?: string;
  description?: string;
  status?: 'active' | 'terminated';
  period?: OcdsPeriod;
  value?: OcdsValue;
  dateSigned?: string;
  documents?: OcdsDocument[];
  milestones?: OcdsMilestone[];
}

export interface OcdsTender {
  id: string;
  title?: string;
  description?: string;
  status: 'planned' | 'active' | 'cancelled' | 'complete';
  /** OCDS's free-text detail of the status: says so when a "planned" package is years old with no tender. */
  statusDetails?: string;
  procuringEntity?: OcdsOrganizationRef;
  items: OcdsItem[];
  value?: OcdsValue;
  procurementMethod?: 'open' | 'selective' | 'limited' | 'direct';
  procurementMethodDetails?: string;
  mainProcurementCategory?: 'goods' | 'works' | 'services';
  tenderPeriod?: OcdsPeriod;
  contractPeriod?: OcdsPeriod;
  eligibilityCriteria?: string;
  numberOfTenderers?: number;
  documents?: OcdsDocument[];
}

export interface OcdsRelease {
  ocid: string;
  id: string;
  date: string;
  tag: string[];
  initiationType: 'tender';
  language: string;
  parties?: OcdsParty[];
  buyer?: OcdsOrganizationRef;
  planning?: { budget?: { description?: string; project?: string; projectID?: string }; documents?: OcdsDocument[] };
  tender: OcdsTender;
  awards?: OcdsAward[];
  contracts?: OcdsContract[];
}

export interface OcdsReleasePackage {
  uri: string;
  version: '1.1';
  extensions: string[];
  publishedDate: string;
  publisher: { name: string; uri?: string };
  license: string;
  publicationPolicy: string;
  releases: OcdsRelease[];
  /** Not in the 1.1 package schema (allowed: it is open): where the next page is. */
  links?: { next: string | null };
}
