// The public JSON of /api/v1: the data layer's objects (src/lib/data) written as a stable, documented
// shape (the field list is on /data). Amounts are numbers of taka; ids are strings (work, firm and
// office ids are 16-digit numbers); dates are ISO 8601; every object links to itself and its page.

import { geometryPublishable } from '@/lib/loc/licence';
import type {
  ChildPlace,
  FirmDetail,
  FirmStats,
  OfficeDetail,
  OfficeStats,
  PlaceDetail,
  PlaceRef,
  PlaceSummary,
  SearchResults,
  StatRow,
  TopParty,
  WorkCardData,
  WorkFull,
} from '@/lib/data';
import { firmPath, officePath, placePath, workPath } from '@/lib/ids';
import { recordKindLabel } from '@/lib/i18n/glossary';

/** Taka from the database's decimal string; null stays null. */
export function amount(taka: string | number | null | undefined): number | null {
  if (taka === null || taka === undefined || taka === '') return null;
  const n = Number(taka);
  return Number.isFinite(n) ? n : null;
}

export const apiPath = {
  work: (recordId: string) => `/api/v1/works/${encodeURIComponent(recordId)}`,
  ocds: (id: string) => `/api/v1/ocds/releases/${encodeURIComponent(id)}`,
  place: (placeId: string) => `/api/v1/places/${encodeURIComponent(placeId)}`,
  placeWorks: (placeId: string) => `/api/v1/places/${encodeURIComponent(placeId)}/works`,
  firm: (firmId: string) => `/api/v1/firms/${firmId}`,
  office: (officeId: string) => `/api/v1/offices/${officeId}`,
};

export function placeRefJson(p: PlaceRef | null, origin: string) {
  if (!p) return null;
  return { id: p.placeId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, slug: p.slug, links: { self: origin + apiPath.place(p.placeId), html: origin + placePath(p) } };
}

/** A work as a list shows it (the same facts as a card on the site). */
export function workSummaryJson(card: WorkCardData, origin: string) {
  return {
    id: card.recordId,
    workId: card.workId,
    headline: { bn: card.headlineBn, en: card.headlineEn },
    title: card.title,
    workType: card.workType,
    stage: card.stage,
    value: card.valueTaka === null ? null : { amount: amount(card.valueTaka), currency: 'BDT', kind: card.valueKind },
    keyDate: card.keyDate,
    place: placeRefJson(card.place, origin),
    precision: card.precision,
    firm: card.firm ? { id: card.firm.firmId, name: card.firm.name, links: { self: origin + apiPath.firm(card.firm.firmId) } } : null,
    office: card.office ? { id: card.office.officeId, name: card.office.name, links: { self: origin + apiPath.office(card.office.officeId) } } : null,
    links: { self: origin + apiPath.work(card.recordId), html: origin + workPath(card.recordId), ocds: origin + apiPath.ocds(card.recordId) },
  };
}

/** One work with everything published about it. */
export function workDetailJson(w: WorkFull, origin: string) {
  const { card } = w;
  return {
    ...workSummaryJson(card, origin),
    ...(w.requestedRecordId !== w.recordId ? { requestedId: w.requestedRecordId } : {}),
    title: { en: w.titleEn, bn: w.titleBn },
    nature: w.nature,
    stage: w.stage,
    baseStage: w.baseStage,
    stageDate: w.stageAt,
    overdue: w.overdue,
    statusPublished: w.statusPublished,
    estimate: amount(w.estimateTaka),
    contractValue: amount(w.contractTaka),
    ministry: w.ministry,
    fiscalYear: w.fiscalYear,
    dates: { published: w.publishedAt, closes: w.closesAt, signed: w.signedAt, plannedCompletion: w.plannedCompletion },
    counts: w.counts,
    location: {
      precision: w.bestPrecision,
      trail: w.trail.map((p) => placeRefJson(p, origin)),
      places: w.places.map((p) => ({
        precision: p.precision,
        place: placeRefJson(p.place, origin),
        // coordinates from an ODbL or unlicensed source stay out of the API (src/lib/loc/licence.ts)
        geometry: geometryPublishable(p.licence) ? p.geometry : null,
        roadCode: p.roadCode,
        evidence: p.evidence,
        confidence: p.confidence,
        source: p.source,
        recordId: p.recordId,
      })),
      officeDistrict: placeRefJson(w.officeDistrict, origin),
    },
    office: w.office
      ? { id: w.office.officeId, name: w.office.name, ministry: w.office.ministry, organization: w.office.organization, districtId: w.office.districtId, address: w.office.address, links: { self: origin + apiPath.office(w.office.officeId), html: origin + officePath(w.office.officeId) } }
      : null,
    firm: w.firm
      ? { id: w.firm.firmId, name: w.firm.name, address: w.firm.address, debarred: w.firm.debarred, links: { self: origin + apiPath.firm(w.firm.firmId), html: origin + firmPath(w.firm.firmId) } }
      : null,
    indicators: w.indicators.map((i) => ({ code: i.code, recordId: i.recordId, detail: i.detail })),
    // each record names its publisher in words (round 2, R1: World Bank, BPPA, ERD, DDM … beside e-GP)
    records: w.records.map(({ valueTaka, ...r }) => ({ ...r, source: recordKindLabel(r.kind, 'en'), value: amount(valueTaka) })),
    syncedAt: w.syncedAt,
    updatedAt: w.updatedAt,
  };
}

export function placeJson(p: PlaceDetail, origin: string) {
  return {
    id: p.placeId,
    tier: p.tier,
    nameBn: p.nameBn,
    nameEn: p.nameEn,
    slug: p.slug,
    parentId: p.parentId,
    districtId: p.districtId,
    divisionId: p.divisionId,
    pcode: p.pcode,
    population: p.population,
    areaSqkm: amount(p.areaSqkm),
    hasOutline: p.hasOutline,
    status: p.status,
    successorId: p.successorId,
    bbox: p.bbox,
    centre: p.centre,
    links: { self: origin + apiPath.place(p.placeId), html: origin + placePath(p), works: origin + apiPath.placeWorks(p.placeId) },
  };
}

export function placeSummaryJson(s: PlaceSummary | null) {
  if (!s) return null;
  return {
    population: s.population,
    fiscalYear: s.fiscalYear,
    previousFiscalYear: s.prevFiscalYear,
    works: s.nWorks,
    taka: amount(s.taka),
    worksThisYear: s.nWorksFy,
    takaThisYear: amount(s.takaFy),
    worksLastYear: s.nWorksPrevFy,
    takaLastYear: amount(s.takaPrevFy),
    tenderOpen: s.nTenderOpen,
    underWay: s.nUnderWay,
    completionUnpublished: s.nCompletionUnpublished,
    overdue: s.nOverdue,
    completed: s.nCompleted,
    placedHereOnly: s.nPlacedHereOnly,
    unplacedOfficeWorks: s.nUnplacedOffice,
    takaPerPersonThisYear: amount(s.takaPerPersonFy),
    takaPerPersonLastYear: amount(s.takaPerPersonPrevFy),
    rankInParent: s.rankInParent,
    siblings: s.nSiblings,
    parentMedianPerPersonLastYear: amount(s.parentMedianPerPersonPrevFy),
    nationalMedianPerPersonLastYear: amount(s.nationalMedianPerPersonPrevFy),
  };
}

export function childPlaceJson(c: ChildPlace, origin: string) {
  return {
    ...placeRefJson(c, origin)!,
    works: c.nWorks,
    taka: amount(c.taka),
    worksThisYear: c.nWorksFy,
    takaThisYear: amount(c.takaFy),
    takaPerPersonLastYear: amount(c.takaPerPersonPrevFy),
    rankInParent: c.rankInParent,
    tenderOpen: c.nTenderOpen,
  };
}

export function statJson(rows: StatRow[]) {
  return rows.map((r) => ({ key: r.key, works: r.n, overdue: r.nOverdue, completionUnpublished: r.nCompletionUnpublished, taka: amount(r.taka) }));
}

function partyJson(p: TopParty, origin: string, kind: 'firm' | 'office') {
  return { id: p.id, name: p.name, works: p.nWorks, taka: amount(p.taka), links: { self: origin + (kind === 'firm' ? apiPath.firm(p.id) : apiPath.office(p.id)) } };
}

function districtJson(d: TopParty & { nameBn: string; nameEn: string }, origin: string) {
  return { id: d.id, nameBn: d.nameBn, nameEn: d.nameEn, works: d.nWorks, taka: amount(d.taka), links: { self: origin + apiPath.place(d.id) } };
}

function yearsJson(rows: { fiscalYear: string; nWorks: number; taka: string | null }[]) {
  return rows.map((y) => ({ fiscalYear: y.fiscalYear, works: y.nWorks, taka: amount(y.taka) }));
}

/**
 * A firm's contracts by the stage of their work, counted as the firm page counts them: "ongoing" is
 * under way with a current status or before its planned finish, never a contract past its planned
 * finish that no source speaks for (review round 1, 9 Dec 2026: 90 of 90 contracts of 2012-16 were
 * "ongoing" here while the page said "completion not published").
 */
function firmStages(f: FirmDetail, stages: { stage: string; n: number }[] | null) {
  if (!stages) return { completed: f.nCompleted, ongoing: f.nOngoing, overdue: f.nOverdue, completionUnpublished: null };
  const n = (key: string) => stages.filter((s) => s.stage === key).reduce((sum, s) => sum + s.n, 0);
  return { completed: n('completed'), ongoing: n('under_way'), overdue: n('overdue'), completionUnpublished: n('completion_unpublished') };
}

export function firmJson(f: FirmDetail, stats: FirmStats | null, origin: string, stages: { stage: string; n: number }[] | null = null) {
  return {
    id: f.firmId,
    name: f.name,
    egpTendererId: f.tendererId,
    address: f.address,
    contracts: f.nContracts,
    contractTaka: amount(f.totalTaka),
    firstSigned: f.firstSigned,
    lastSigned: f.lastSigned,
    ...firmStages(f, stages),
    onTime: f.nOnTime,
    late: f.nLate,
    offices: f.nOffices,
    debarred: f.debarred,
    // Matched by name (and district) against e-GP's debarment list: "a firm of this name is listed".
    debarments: f.debarments,
    byYear: stats ? yearsJson(stats.byYear) : [],
    topOffices: stats ? stats.offices.map((o) => partyJson(o, origin, 'office')) : [],
    districts: stats ? stats.districts.map((d) => districtJson(d, origin)) : [],
    links: { self: origin + apiPath.firm(f.firmId), html: origin + firmPath(f.firmId), works: `${origin}/api/v1/works?firm=${f.firmId}` },
  };
}

export function officeJson(o: OfficeDetail, stats: OfficeStats | null, origin: string) {
  return {
    id: o.officeId,
    name: o.name,
    ministry: o.ministry,
    organization: o.organization,
    district: placeRefJson(o.district, origin),
    address: o.address,
    works: o.nWorks,
    taka: amount(o.totalTaka),
    contracts: o.nContracts,
    contractTaka: amount(o.contractTaka),
    byYear: stats ? yearsJson(stats.byYear) : [],
    topFirms: stats ? stats.firms.map((f) => partyJson(f, origin, 'firm')) : [],
    districts: stats ? stats.districts.map((d) => districtJson(d, origin)) : [],
    links: { self: origin + apiPath.office(o.officeId), html: origin + officePath(o.officeId), works: `${origin}/api/v1/works?office=${o.officeId}` },
  };
}

export function searchJson(r: SearchResults, origin: string) {
  return {
    q: r.q,
    exact: r.exact ? { id: r.exact.recordId, links: { self: origin + apiPath.work(r.exact.recordId), html: origin + workPath(r.exact.recordId) } } : null,
    places: r.places.map((p) => ({ ...placeRefJson(p, origin)!, matched: p.matched, parentNameBn: p.parentNameBn, parentNameEn: p.parentNameEn })),
    works: r.works.map((w) => workSummaryJson(w, origin)),
    firms: r.firms.map((f) => ({ id: f.id, name: f.name, address: f.detail, works: f.nWorks, links: { self: origin + apiPath.firm(f.id) } })),
    offices: r.offices.map((o) => ({ id: o.id, name: o.name, organization: o.detail, works: o.nWorks, links: { self: origin + apiPath.office(o.id) } })),
  };
}
