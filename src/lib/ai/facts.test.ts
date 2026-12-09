import { describe, expect, it } from 'vitest';
import type { WorkFull, WorkRecord } from '../data/works';
import { buildFactSheet, canonicalJson, dhakaDate, factSheetHash, sheetAmounts, sheetDates } from './facts';

const KAPASIA = { placeId: 'U-166', tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'gazipur-kapasia' };
const GAZIPUR = { placeId: 'D-20', tier: 'district' as const, nameBn: 'গাজীপুর', nameEn: 'Gazipur', slug: 'gazipur' };
const DHAKA_DIV = { placeId: 'DIV-3', tier: 'division' as const, nameBn: 'ঢাকা', nameEn: 'Dhaka', slug: 'dhaka-division' };

function record(over: Partial<WorkRecord>): WorkRecord {
  return {
    recordId: 'T-1',
    kind: 'tender',
    sourceUrl: null,
    titleEn: null,
    titleBn: null,
    description: null,
    ministry: null,
    organization: null,
    officeName: null,
    officeId: null,
    procurementNature: null,
    procurementMethod: null,
    fundingSource: null,
    developmentPartner: null,
    projectCode: null,
    projectName: null,
    packageNo: null,
    tenderId: null,
    valueTaka: null,
    valueKind: null,
    fiscalYear: null,
    publishedAt: null,
    closesAt: null,
    opensAt: null,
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
    syncedAt: null,
    ...over,
  };
}

/** An open tender for a road in Kapasia, as getWork returns it. */
function tenderWork(over: Partial<WorkFull> = {}): WorkFull {
  const title = 'Improvement of Toke-Barmi Road (Ch. 0-2500m) by BC';
  return {
    card: {
      workId: '1',
      recordId: 'T-1',
      headlineBn: 'কাপাসিয়া উপজেলায় সড়কের কাজ',
      headlineEn: 'Road work in Kapasia upazila',
      title,
      workType: 'road',
      stage: 'tender_open',
      valueTaka: '23456789.00',
      valueKind: 'estimate',
      keyDate: '2026-12-24T07:00:00.000Z',
      place: KAPASIA,
      precision: 4,
      firm: null,
      office: { officeId: '9', name: 'Office of the Upazila Engineer, Kapasia' },
    },
    workId: '1',
    requestedRecordId: 'T-1',
    recordId: 'T-1',
    titleEn: title,
    titleBn: null,
    nature: 'works',
    stage: 'tender_open',
    baseStage: 'tender_open',
    stageAt: '2026-12-08',
    overdue: false,
    statusPublished: false,
    estimateTaka: '23456789.00',
    contractTaka: null,
    ministry: 'Ministry of Local Government',
    fiscalYear: '2026-27',
    publishedAt: '2026-12-08T04:00:00.000Z',
    // 13:00 in Dhaka.
    closesAt: '2026-12-24T07:00:00.000Z',
    signedAt: null,
    plannedCompletion: '2027-06-30',
    counts: { records: 2, plans: 1, tenders: 1, contracts: 0 },
    bestPrecision: 4,
    trail: [DHAKA_DIV, GAZIPUR, KAPASIA],
    officeDistrict: GAZIPUR,
    records: [
      record({
        recordId: 'P-1',
        kind: 'plan',
        titleEn: title,
        organization: 'Local Government Engineering Department (LGED)',
        fundingSource: 'Government',
        detail: { planned_advertisement: '2026-11-15' },
      }),
      record({
        recordId: 'T-1',
        kind: 'tender',
        titleEn: title,
        description: `${title}.`,
        organization: 'Local Government Engineering Department (LGED)',
        fundingSource: 'Government',
        developmentPartner: '//findDevPart();',
        projectName: 'Not applicable',
        plannedStart: '2027-01-10',
        detail: { lot: { location: 'Toke union, Kapasia' } },
        syncedAt: '2026-12-09T01:00:00.000Z',
      }),
    ],
    places: [
      { seq: 1, precision: 4, place: KAPASIA, geometry: null, roadCode: null, evidence: 'upazila', confidence: 'high', source: 'warehouse', recordId: 'T-1', differsFromOffice: false },
      { seq: 2, precision: 5, place: GAZIPUR, geometry: null, roadCode: null, evidence: 'district', confidence: 'high', source: 'warehouse', recordId: 'P-1', differsFromOffice: false },
    ],
    indicators: [],
    firm: null,
    office: { officeId: '9', name: 'Office of the Upazila Engineer, Kapasia', ministry: null, organization: 'Local Government Engineering Department (LGED)', districtId: 'D-20', address: null, nWorks: 120, totalTaka: '1' },
    syncedAt: '2026-12-09T01:00:00.000Z',
    updatedAt: '2026-12-09T01:00:00.000Z',
    ...over,
  };
}

describe('buildFactSheet', () => {
  const sheet = buildFactSheet(tenderWork());

  it('says what, where, who buys, how much and when, in both languages', () => {
    expect(sheet.stage).toEqual({ key: 'tender_open', bn: 'টেন্ডার খোলা', en: 'Tender open' });
    expect(sheet.what.type).toEqual({ key: 'road', bn: 'রাস্তা', en: 'Road' });
    expect(sheet.what.location_text).toBe('Toke union, Kapasia');
    expect(sheet.where.places).toEqual([{ bn: 'কাপাসিয়া উপজেলা'.normalize('NFC'), en: 'Kapasia Upazila', in_bn: 'কাপাসিয়া উপজেলায়'.normalize('NFC') }]);
    expect(sheet.where.district).toEqual({ bn: 'গাজীপুর জেলা', en: 'Gazipur District' });
    expect(sheet.where.precision.level).toBe(4);
    expect(sheet.buyer.organization).toEqual({ en: 'Local Government Engineering Department (LGED)', bn: 'স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি)' });
    expect(sheet.buyer.funding).toEqual({ as_published: 'Government', bn: 'সরকারি টাকা', en: 'government money' });
    expect(sheet.money).toEqual([
      {
        kind: 'estimate',
        label: { bn: 'আনুমানিক খরচ', en: 'Estimated cost' },
        taka: '23456789',
        about: { bn: '২.৩ কোটি টাকা', en: 'Tk 2.3 crore' },
        exact: { bn: '২,৩৪,৫৬,৭৮৯ টাকা', en: 'Tk 2,34,56,789' },
      },
    ]);
  });

  it('gives dates in Dhaka, with the closing time', () => {
    const closes = sheet.dates.find((d) => d.kind === 'tender_closes');
    expect(closes).toEqual({
      kind: 'tender_closes',
      label: { bn: 'টেন্ডার জমার শেষ সময়', en: 'Tender closes' },
      date: '2026-12-24',
      text: { bn: '২৪ ডিসেম্বর ২০২৬', en: '24 December 2026' },
      time: { bn: 'দুপুর ১:০০', en: '1:00 pm' },
    });
    expect(sheetDates(sheet)).toEqual(['2026-12-08', '2026-12-24', '2027-01-10', '2027-06-30']);
    // "Tender expected" belongs to a planned work only.
    expect(sheet.dates.some((d) => d.kind === 'tender_expected')).toBe(false);
    expect(sheetAmounts(sheet)).toEqual([23456789]);
  });

  it('leaves out what is not a fact: a description that repeats the title, page code, "not applicable", sync times', () => {
    expect(sheet.what.description).toBeUndefined();
    expect(sheet.buyer.development_partner).toBeUndefined();
    expect(sheet.buyer.project).toBeUndefined();
    expect(canonicalJson(sheet)).not.toContain('2026-12-09');
    expect(sheet.buyer.ministry).toBeUndefined();
  });

  it('for a work that is not placed, names only the buying office district', () => {
    const s = buildFactSheet(tenderWork({ bestPrecision: 6, places: [], trail: [] }));
    expect(s.where.places).toEqual([]);
    expect(s.where.office_district).toEqual({ bn: 'গাজীপুর জেলা', en: 'Gazipur District' });
    expect(s.where.district).toBeUndefined();
  });

  it('for a planned work gives the expected tender date; for a completed one the finish', () => {
    const planned = buildFactSheet(tenderWork({ stage: 'planned', baseStage: 'planned', publishedAt: null, closesAt: null }));
    expect(planned.dates.map((d) => d.kind)).toEqual(['tender_expected', 'planned_start', 'planned_completion']);
    const done = tenderWork({ stage: 'completed', baseStage: 'completed', stageAt: '2027-05-02', signedAt: '2027-01-05', contractTaka: '22000000', firm: { firmId: '5', name: 'M/S Rahman Enterprise', address: null, nContracts: 3, totalTaka: '1', debarred: false } });
    done.records.push(record({ recordId: 'C-1', kind: 'contract', actualEnd: '2027-05-01' }));
    const s = buildFactSheet(done);
    expect(s.dates.at(-1)).toMatchObject({ kind: 'finished', date: '2027-05-01' });
    expect(s.firm).toBe('M/S Rahman Enterprise');
    expect(s.money.map((m) => m.kind)).toEqual(['estimate', 'contract']);
  });
});

describe('factSheetHash', () => {
  it('is stable, ignores key order and the sync time, and changes with any fact', () => {
    const a = factSheetHash(buildFactSheet(tenderWork()));
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(factSheetHash(buildFactSheet(tenderWork({ syncedAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' })))).toBe(a);
    expect(factSheetHash(buildFactSheet(tenderWork({ stage: 'tender_closed', baseStage: 'tender_closed' })))).not.toBe(a);
    expect(factSheetHash(buildFactSheet(tenderWork({ plannedCompletion: '2027-07-31' })))).not.toBe(a);
    expect(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: 2 }], c: undefined } })).toBe('{"a":{"d":[2,{"x":2,"y":1}]},"b":1}');
  });
});

describe('dhakaDate', () => {
  it('turns a timestamp into the Dhaka calendar date', () => {
    expect(dhakaDate('2026-12-24T19:00:00.000Z')).toBe('2026-12-25');
    expect(dhakaDate('2027-06-30')).toBe('2027-06-30');
    expect(dhakaDate(null)).toBeNull();
  });
});
