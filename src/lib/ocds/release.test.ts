// The release builder on made-up works shaped like `pub` rows (names and numbers are invented), each
// checked against the official OCDS 1.1.5 schema with the Location extension.

import { describe, expect, it } from 'vitest';
import { parseRecordId } from '../ids/record';
import { buildPackage, buildRelease, STALE_PLAN_DETAILS, type BuildContext } from './release';
import { stableId } from './rules';
import type { OcdsRecord, OcdsWork, OcdsWorkPlace } from './types';
import { formatErrors, validateRelease, validateReleasePackage } from './validate';

const ctx: BuildContext = { today: '2026-12-09', fallbackDate: '2026-12-09T02:57:34Z' };

function record(recordId: string, fields: Partial<OcdsRecord> = {}): OcdsRecord {
  const kind = parseRecordId(recordId)!.kind;
  return {
    recordId,
    kind,
    tenderId: null,
    sourceUrl: null,
    titleEn: null,
    titleBn: null,
    description: null,
    officeId: '9001',
    procurementNature: 'works',
    procurementMethod: null,
    fundingSource: null,
    projectCode: null,
    projectName: null,
    valueTaka: null,
    publishedAt: null,
    closesAt: null,
    signedAt: null,
    plannedStart: null,
    plannedCompletion: null,
    actualEnd: null,
    status: null,
    firmId: null,
    nBids: null,
    officialName: null,
    officialDesignation: null,
    officialPhone: null,
    officialEmail: null,
    officeAddress: null,
    detail: {},
    syncedAt: '2026-12-08T20:00:00.000Z',
    ...fields,
  };
}

const kapasia = { placeId: 'U-166', tier: 'upazila' as const, nameEn: 'Kapasia', nameBn: 'কাপাসিয়া', districtNameEn: 'Gazipur' };
const union = { placeId: 'UN-1', tier: 'union' as const, nameEn: 'Example', nameBn: 'উদাহরণ', districtNameEn: 'Gazipur' };
const placeRow = (seq: number, precision: OcdsWorkPlace['precision'], place: OcdsWorkPlace['place'], geometry: OcdsWorkPlace['geometry'] = null, roadCode: string | null = null): OcdsWorkPlace => ({
  seq,
  precision,
  place,
  geometry,
  roadCode,
});

/** A work named after `root` (its id is the root's stable id, as in the build). */
function work(root: string, records: OcdsRecord[], fields: Partial<OcdsWork> = {}): OcdsWork {
  return {
    workId: stableId(root),
    titleEn: 'Construction of a drain beside the example road',
    titleBn: null,
    workType: 'water_sanitation',
    stage: 'under_way',
    overdue: false,
    statusPublished: false,
    estimateTaka: '5500000',
    plannedCompletion: '2025-12-31',
    officeId: '9001',
    records,
    places: [placeRow(1, 4, kapasia)],
    offices: { '9001': { officeId: '9001', name: 'Office of the Executive Engineer, Example', address: 'Example Road, Gazipur', districtNameEn: 'Gazipur' } },
    firms: { '77': { firmId: '77', name: 'Example Builders Ltd.', address: 'Example Bazar, Dhaka' } },
    ...fields,
  };
}

const plan = record('P-346833', {
  sourceUrl: 'https://www.eprocure.gov.bd/resources/common/ViewPackageDetail.jsp?appId=1&pkgId=2&pkgType=Package&from=home',
  titleEn: 'Construction of a drain beside the example road',
  procurementMethod: 'Open Tendering Method',
  valueTaka: '5500000',
  fundingSource: 'Government',
  projectName: 'Example Infrastructure Project',
  projectCode: '224246100',
  plannedCompletion: '2026-02-14',
  detail: {
    budget_type: 'Development',
    planned_advertisement: '2025-03-04',
    planned_submission: '2025-03-25',
    planned_signing: '2025-05-20',
    lots: [{ lot_no: 'Single', unit: 'M', quantity: 485, estimate_taka: 5500000 }],
  },
});
const tender = record('T-1082903', {
  tenderId: '1082903',
  sourceUrl: 'https://www.eprocure.gov.bd/resources/common/ViewTender.jsp?id=1082903',
  titleEn: 'Construction of a drain beside the example road',
  procurementMethod: 'Open Tendering Method (OTM)',
  publishedAt: '2025-03-16T03:00:00.000Z',
  closesAt: '2025-04-07T06:00:00.000Z',
  officialName: 'A. Example',
  officialDesignation: 'Executive Engineer',
  officialEmail: 'ee@example.gov.bd',
  officeAddress: 'Example Road, Gazipur',
  detail: { eligibility: 'As per tender data sheet', lot: { tentative_start: '2025-05-01', tentative_completion: '2025-12-31' } },
});
const contract = record('C-172680', {
  tenderId: '1082903',
  sourceUrl: 'https://www.eprocure.gov.bd/resources/common/ViewAwardedContracts.jsp?pkgLotId=1695287',
  titleEn: 'Construction of a drain beside the example road',
  procurementMethod: 'OTM',
  valueTaka: '4895316.9',
  signedAt: '2025-05-07',
  plannedStart: '2025-05-08',
  plannedCompletion: '2025-12-31',
  firmId: '77',
  nBids: 5,
  detail: { notification_of_award_on: '2025-04-22', contract_description: 'Drain, 235 m', contractor: 'EXAMPLE BUILDERS LTD.' },
});

function valid(release: unknown) {
  const errors = validateRelease(release);
  expect(errors, formatErrors(errors)).toEqual([]);
}

describe('buildRelease', () => {
  it('builds the whole story of a planned, tendered and contracted work', () => {
    const r = buildRelease(work('P-346833', [contract, tender, plan]), ctx)!;
    valid(r);
    expect(r.ocid).toBe('ocds-deshmap-P-346833');
    expect(r.id).toMatch(/^P-346833-[0-9a-f]{12}$/);
    expect(r.tag).toEqual(['planning', 'tender', 'award', 'contract']);
    expect(r.date).toBe('2025-05-07T00:00:00+06:00');
    expect(r.buyer).toEqual({ id: 'office-9001', name: 'Office of the Executive Engineer, Example' });
    expect(r.parties?.map((p) => [p.id, p.roles])).toEqual([
      ['office-9001', ['buyer', 'procuringEntity']],
      ['firm-77', ['supplier', 'tenderer']],
    ]);
    expect(r.parties?.[0].contactPoint).toEqual({ name: 'A. Example, Executive Engineer', email: 'ee@example.gov.bd' });
    expect(r.planning?.budget).toEqual({ description: 'Development, Government', project: 'Example Infrastructure Project', projectID: '224246100' });
    expect(r.planning?.documents?.[0]).toMatchObject({ id: 'P-346833', documentType: 'procurementPlan' });

    const t = r.tender;
    expect(t).toMatchObject({
      id: '1082903',
      status: 'complete',
      value: { amount: 5500000, currency: 'BDT' },
      procurementMethod: 'open',
      procurementMethodDetails: 'Open Tendering Method (OTM)',
      mainProcurementCategory: 'works',
      tenderPeriod: { startDate: '2025-03-16T03:00:00Z', endDate: '2025-04-07T06:00:00Z' },
      numberOfTenderers: 5,
      eligibilityCriteria: 'As per tender data sheet',
    });
    expect(t.contractPeriod).toBeUndefined();
    expect(t.items).toEqual([
      {
        id: '1',
        description: 'Construction of a drain beside the example road',
        classification: { scheme: 'DESHMAP-WORK-TYPE', id: 'water_sanitation', description: 'Water and sanitation' },
        quantity: 485,
        unit: { name: 'M' },
        deliveryLocation: {
          description: 'Somewhere in this upazila (DeshMap precision P4): Kapasia Upazila, Gazipur District',
          gazetteer: { scheme: 'DESHMAP', identifiers: ['U-166'] },
        },
      },
    ]);

    expect(r.awards).toEqual([
      {
        id: 'C-172680-award',
        title: 'Construction of a drain beside the example road',
        status: 'active',
        date: '2025-04-22T00:00:00+06:00',
        value: { amount: 4895316.9, currency: 'BDT' },
        suppliers: [{ id: 'firm-77', name: 'Example Builders Ltd.' }],
        contractPeriod: { startDate: '2025-05-08T00:00:00+06:00', endDate: '2025-12-31T00:00:00+06:00' },
      },
    ]);
    // Past its planned completion with no current status: no contract status, a milestone that says so.
    const c = r.contracts![0];
    expect(c.status).toBeUndefined();
    expect(c.milestones).toEqual([
      {
        id: 'completion',
        title: 'Completion of the work',
        type: 'delivery',
        dueDate: '2025-12-31T00:00:00+06:00',
        description: 'Completion not published: no current status from e-GP says whether the work is finished.',
      },
    ]);
    expect(c).toMatchObject({ id: 'C-172680', awardID: 'C-172680-award', dateSigned: '2025-05-07T00:00:00+06:00', description: 'Drain, 235 m' });
    expect(c.documents?.[0]).toMatchObject({ id: 'C-172680', documentType: 'awardNotice', url: contract.sourceUrl });
  });

  it('is the same release, with the same id, however the records arrive', () => {
    const a = buildRelease(work('P-346833', [contract, tender, plan]), ctx)!;
    const b = buildRelease(work('P-346833', [plan, contract, tender]), ctx)!;
    expect(b).toEqual(a);
    const changed = buildRelease(work('P-346833', [plan, tender, { ...contract, valueTaka: '4895317' }]), ctx)!;
    expect(changed.id).not.toBe(a.id);
  });

  it('a package not yet tendered is planned, with its planned dates', () => {
    const r = buildRelease(work('P-346833', [plan], { stage: 'planned' }), ctx)!;
    valid(r);
    expect(r.tag).toEqual(['planning']);
    expect(r.tender).toMatchObject({
      id: 'P-346833',
      status: 'planned',
      tenderPeriod: { startDate: '2025-03-04T00:00:00+06:00', endDate: '2025-03-25T00:00:00+06:00' },
      contractPeriod: { startDate: '2025-05-20T00:00:00+06:00', endDate: '2026-02-14T00:00:00+06:00' },
    });
    // Nothing dated happened yet: the release is dated by when the plan page was read.
    expect(r.date).toBe('2026-12-08T20:00:00Z');
  });

  // Review round 2 (9 Dec 2026): stale plans were plain "planned" in OCDS.
  it('a stale plan stays planned and says so in statusDetails', () => {
    const r = buildRelease(work('P-346833', [plan], { stage: 'planned', planStale: true }), ctx)!;
    valid(r);
    expect(r.tender).toMatchObject({ status: 'planned', statusDetails: STALE_PLAN_DETAILS });
    expect(buildRelease(work('P-346833', [plan], { stage: 'planned' }), ctx)!.tender.statusDetails).toBeUndefined();
  });

  it('an open tender is active; a cancelled one without a contract is cancelled', () => {
    const open = buildRelease(work('P-346833', [plan, tender], { stage: 'tender_open' }), ctx)!;
    valid(open);
    expect(open.tender.status).toBe('active');
    expect(open.tag).toEqual(['planning', 'tender']);
    expect(open.tender.contractPeriod).toEqual({ startDate: '2025-05-01T00:00:00+06:00', endDate: '2025-12-31T00:00:00+06:00' });
    const cancelled = buildRelease(work('P-346833', [plan, tender], { stage: 'cancelled' }), ctx)!;
    valid(cancelled);
    expect(cancelled.tender.status).toBe('cancelled');
    expect(cancelled.tag).toEqual(['planning', 'tender', 'tenderCancellation']);
  });

  it('a completed contract has closed and met its completion', () => {
    const done = { ...contract, status: 'Completed', actualEnd: '2025-11-20', detail: { ...contract.detail, ecms: { status: 'Completed', end: '2025-11-20' } } };
    const r = buildRelease(work('P-346833', [plan, tender, done], { stage: 'completed', statusPublished: true }), ctx)!;
    valid(r);
    expect(r.tag).toEqual(['planning', 'tender', 'award', 'contract', 'implementation']);
    expect(r.contracts![0].status).toBe('terminated');
    expect(r.contracts![0].milestones![0]).toMatchObject({ status: 'met', dateMet: '2025-11-20T00:00:00+06:00' });
    expect(r.date).toBe('2025-11-20T00:00:00+06:00');
  });

  it('a contract terminated early says so', () => {
    const r = buildRelease(work('P-346833', [plan, tender, contract], { stage: 'cancelled' }), ctx)!;
    valid(r);
    expect(r.tender.status).toBe('complete');
    expect(r.tag).toContain('contractTermination');
    expect(r.contracts![0].status).toBe('terminated');
    expect(r.contracts![0].milestones![0].status).toBeUndefined();
  });

  it('an overdue contract has not met its completion; one in time is scheduled', () => {
    const overdue = buildRelease(work('P-346833', [plan, tender, contract], { overdue: true, statusPublished: true }), ctx)!;
    valid(overdue);
    expect(overdue.contracts![0]).toMatchObject({ status: 'active', milestones: [{ status: 'notMet' }] });
    expect(overdue.tag).toContain('implementation');
    const inTime = buildRelease(work('P-346833', [plan, tender, { ...contract, plannedCompletion: '2027-06-30' }]), ctx)!;
    expect(inTime.contracts![0]).toMatchObject({ status: 'active', milestones: [{ status: 'scheduled' }] });
    expect(inTime.tag).not.toContain('implementation');
  });

  it('several contracts: one award and contract each, each with its firm', () => {
    const second = { ...contract, recordId: 'C-172681', firmId: '78', valueTaka: '1000000', signedAt: '2025-05-09', nBids: 2 };
    const w = work('P-346833', [plan, tender, contract, second]);
    w.firms['78'] = { firmId: '78', name: 'Second Example Traders', address: null };
    const r = buildRelease(w, ctx)!;
    valid(r);
    expect(r.awards!.map((a) => a.suppliers![0].id)).toEqual(['firm-77', 'firm-78']);
    expect(r.contracts!.map((c) => c.id)).toEqual(['C-172680', 'C-172681']);
    expect(r.parties!.map((p) => p.id)).toEqual(['office-9001', 'firm-77', 'firm-78']);
    // Bids belong to one tender lot each: not added up across contracts.
    expect(r.tender.numberOfTenderers).toBeUndefined();
  });

  it('a contract with no tender notice keeps the e-GP tender number as the tender id', () => {
    const r = buildRelease(work('C-172680', [contract]), ctx)!;
    valid(r);
    expect(r.ocid).toBe('ocds-deshmap-C-172680');
    expect(r.tag).toEqual(['award', 'contract']);
    expect(r.tender).toMatchObject({ id: '1082903', status: 'complete', procurementMethod: 'open' });
  });

  it('puts points and road lines in the location, and a work with no place gets none', () => {
    const point = placeRow(1, 1, union, { type: 'Point', coordinates: [90.51, 24.12] });
    const road = placeRow(2, 2, kapasia, { type: 'MultiLineString', coordinates: [[[90.1, 24.0], [90.2, 24.1]]] }, '333325073');
    const r = buildRelease(work('P-346833', [plan, tender, contract], { places: [road, point, placeRow(3, 4, kapasia)] }), ctx)!;
    valid(r);
    expect(r.tender.items.map((i) => i.deliveryLocation?.geometry?.type ?? null)).toEqual(['Point', 'LineString', null]);
    expect(r.tender.items.map((i) => i.id)).toEqual(['1', '2', '3']);
    // Several items: the plan's one lot cannot be said to be any one of them.
    expect(r.tender.items[0].quantity).toBeUndefined();

    const none = buildRelease(work('P-346833', [plan, tender, contract], { places: [placeRow(1, 6, null)] }), ctx)!;
    valid(none);
    expect(none.tender.items).toHaveLength(1);
    expect(none.tender.items[0].deliveryLocation).toBeUndefined();
  });

  it('leaves out council works and ADP projects, which are not contracting processes', () => {
    expect(buildRelease(work('L-e2116e4fd19f', [record('L-e2116e4fd19f')]), ctx)).toBeNull();
    expect(buildRelease(work('G-672d9b1c-8fcd-4f42-b7f2-132074497d16', [record('G-672d9b1c-8fcd-4f42-b7f2-132074497d16')]), ctx)).toBeNull();
  });

  it('publishes awards made outside e-GP, naming their source (round 2, R1)', () => {
    // alone: the World Bank notice and its contract are the release's awards, the dollars as printed
    const wn = record('WN-OP00100015', { valueTaka: '4466800', sourceUrl: 'https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00100015', detail: { winners: [{ name: 'Example Builders Ltd' }] } });
    const wc = record('WC-1878174', { signedAt: '2025-06-25', detail: { amount_usd: 3130885.61, supplier: 'Example JV' } });
    const alone = buildRelease(work('WN-OP00100015', [wn, wc]), ctx)!;
    valid(alone);
    expect(alone.awards!.map((a) => a.value)).toEqual([{ amount: 4466800, currency: 'BDT' }, { amount: 3130885.61, currency: 'USD' }]);
    expect(alone.parties!.filter((p) => p.roles.includes('supplier')).map((p) => p.name)).toEqual(['Example Builders Ltd', 'Example JV']);
    expect(alone.contracts![0].documents?.[0].title).toBe('World Bank contract award notice');
    expect(alone.contracts![0].milestones?.[0].description).toMatch(/source of this award publishes no status/);
    // beside an e-GP process: one more document, the e-GP contract stays the award
    const b = record('B-12840', { sourceUrl: 'https://bppa.gov.bd/example', valueTaka: '73016636' });
    const withEgp = buildRelease(work('P-346833', [plan, tender, contract, b]), ctx)!;
    valid(withEgp);
    expect(withEgp.awards).toHaveLength(1);
    expect(withEgp.tender.documents!.map((d) => d.title)).toContain('Contract award report on the BPPA website');
  });

  it('an award printed in euros is valued in euros, never converted (independent check of R1)', () => {
    const b = record('B-13000', { sourceUrl: 'https://bppa.gov.bd/example', detail: { amount_foreign: 9595, amount_currency: 'EUR' } });
    const r = buildRelease(work('B-13000', [b]), ctx)!;
    valid(r);
    expect(r.awards!.map((a) => a.value)).toEqual([{ amount: 9595, currency: 'EUR' }]);
  });

  it('leaves out the other round-2 sources that are not contracting processes', () => {
    for (const id of ['A-224402300', 'E-694031d835ce18e1c0555f60', 'ER-1666', 'R-286', 'DL-476', 'AP-0123456789ab']) {
      expect(buildRelease(work(id, [record(id)]), ctx), id).toBeNull();
    }
  });

  it('falls back to the work id when no member is the root', () => {
    const w = work('P-346833', [contract]);
    const r = buildRelease(w, ctx)!;
    expect(r.ocid).toBe(`ocds-deshmap-W${w.workId}`);
    expect(r.id).toMatch(new RegExp(`^W${w.workId}-[0-9a-f]{12}$`));
  });
});

describe('buildPackage', () => {
  it('wraps releases in a valid OCDS 1.1 release package naming the extension, licence and publisher', () => {
    const r = buildRelease(work('P-346833', [plan, tender, contract]), ctx)!;
    const pkg = buildPackage([r], { origin: 'https://deshmap.example', uri: 'https://deshmap.example/api/v1/ocds/releases/ocds-deshmap-P-346833', publishedDate: '2026-12-09T02:57:34.335Z' }, null);
    const errors = validateReleasePackage(pkg);
    expect(errors, formatErrors(errors)).toEqual([]);
    expect(pkg).toMatchObject({
      version: '1.1',
      publishedDate: '2026-12-09T02:57:34.335Z',
      publisher: { name: 'DeshMap', uri: 'https://deshmap.example' },
      license: 'https://creativecommons.org/licenses/by/4.0/',
      publicationPolicy: 'https://deshmap.example/data#ocds',
      links: { next: null },
    });
    expect(pkg.extensions[0]).toMatch(/ocds_location_extension\/v1\.1\.5\/extension\.json$/);
  });
});
