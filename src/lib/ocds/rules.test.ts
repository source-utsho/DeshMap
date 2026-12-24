import { describe, expect, it } from 'vitest';
import {
  cleanUrl,
  compact,
  contractCompleted,
  contractState,
  latestDate,
  locationGroups,
  locationOf,
  money,
  ocdsDateTime,
  ocidFor,
  RHD_ROAD_NO,
  parseOcid,
  procurementCategory,
  procurementMethod,
  releaseId,
  rootRecordId,
  stableId,
  tenderStatus,
} from './rules';
import type { OcdsWorkPlace } from './types';

describe('identifiers', () => {
  it('derives a work id from a record id exactly as etl.stable_id does', () => {
    // Checked against the database: etl.stable_id('P-346833') = 1578148638897901.
    expect(stableId('P-346833')).toBe('1578148638897901');
    expect(Number(stableId('T-1'))).toBeLessThan(2 ** 52);
  });

  it('finds the root record among the members and builds the ocid from it', () => {
    const workId = stableId('P-346833');
    expect(rootRecordId(workId, ['T-1082903', 'C-172680', 'P-346833'])).toBe('P-346833');
    expect(ocidFor(workId, ['C-172680', 'P-346833'])).toBe('ocds-deshmap-P-346833');
    expect(rootRecordId(workId, ['C-172680'])).toBeNull();
    expect(ocidFor(workId, ['C-172680'])).toBe(`ocds-deshmap-W${workId}`);
  });

  it('reads an ocid back to a record id or a work id', () => {
    expect(parseOcid('ocds-deshmap-P-346833')).toEqual({ recordId: 'P-346833' });
    expect(parseOcid('ocds-deshmap-W1578148638897901')).toEqual({ workId: '1578148638897901' });
    expect(parseOcid('ocds-213czf-000-00001')).toBeNull();
    expect(parseOcid('ocds-deshmap-')).toBeNull();
  });

  it('gives a release id that changes with the content and only then', () => {
    const a = releaseId('P-1', { tag: ['planning'] });
    expect(a).toMatch(/^P-1-[0-9a-f]{12}$/);
    expect(releaseId('P-1', { tag: ['planning'] })).toBe(a);
    expect(releaseId('P-1', { tag: ['tender'] })).not.toBe(a);
  });
});

describe('procurementMethod', () => {
  it.each([
    ['Open Tendering Method', 'open'],
    ['OTM', 'open'],
    ['Open Tendering Method (OTM)', 'open'],
    ['One stage Two Envelopes Tendering Method (OSTETM)', 'open'],
    ['Two Stage Tendering Method', 'open'],
    ['Design Contest', 'open'],
    ['Limited Tendering Method', 'limited'],
    ['LTM', 'limited'],
    ['Request For Quotation Unit Rate (RFQU)', 'limited'],
    ['RFQL', 'limited'],
    ['Individual Consultant (IC)', 'limited'],
    ['Direct Procurement', 'direct'],
    ['DPM', 'direct'],
    ['Single Source Selection (SSS)', 'direct'],
    ['Quality Cost Based Selection (QCBS)', 'selective'],
    ['Selection under a Fixed Budget', 'selective'],
    ['Least Cost Selection', 'selective'],
    ['Selection Based on Consultants Qualification', 'selective'],
  ])('%s → %s', (text, method) => {
    expect(procurementMethod(text)).toBe(method);
  });

  it('says nothing when the method cannot be told', () => {
    expect(procurementMethod('Community Service Organisation')).toBeNull();
    expect(procurementMethod('')).toBeNull();
    expect(procurementMethod(null)).toBeNull();
  });

  it('maps the nature to the main category', () => {
    expect(procurementCategory('works')).toBe('works');
    expect(procurementCategory(' Goods ')).toBe('goods');
    expect(procurementCategory('consultancy')).toBeNull();
  });
});

describe('dates and money', () => {
  it('reads a calendar date as midnight in Dhaka and keeps a timestamp’s instant', () => {
    expect(ocdsDateTime('2025-05-07')).toBe('2025-05-07T00:00:00+06:00');
    expect(ocdsDateTime('2025-03-16T03:00:00.000Z')).toBe('2025-03-16T03:00:00Z');
    expect(ocdsDateTime('2025-03-16T09:00:00+06:00')).toBe('2025-03-16T03:00:00Z');
    expect(ocdsDateTime('2025-02-30')).toBeNull();
    expect(ocdsDateTime('31-03-2024')).toBeNull();
    expect(ocdsDateTime(20250101)).toBeNull();
  });

  it('picks the latest date', () => {
    expect(latestDate(['2025-05-07T00:00:00+06:00', null, '2025-05-06T20:00:00Z'])).toBe('2025-05-06T20:00:00Z');
    expect(latestDate([null, undefined])).toBeNull();
  });

  it('writes taka as a BDT value and never invents one', () => {
    expect(money('4895316.9')).toEqual({ amount: 4895316.9, currency: 'BDT' });
    expect(money(0)).toEqual({ amount: 0, currency: 'BDT' });
    expect(money(null)).toBeNull();
    expect(money('')).toBeNull();
    expect(money('-5')).toBeNull();
  });

  it('keeps only absolute web addresses, encoded', () => {
    expect(cleanUrl('https://www.eprocure.gov.bd/x.jsp?id=1&a=b')).toBe('https://www.eprocure.gov.bd/x.jsp?id=1&a=b');
    expect(cleanUrl('https://example.gov.bd/a b')).toBe('https://example.gov.bd/a%20b');
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('/relative')).toBeNull();
  });
});

describe('statuses', () => {
  it('tender status follows the stage', () => {
    expect(tenderStatus('planned', false)).toBe('planned');
    expect(tenderStatus('tender_open', false)).toBe('active');
    expect(tenderStatus('tender_closed', false)).toBe('active');
    expect(tenderStatus('cancelled', false)).toBe('cancelled');
    expect(tenderStatus('under_way', true)).toBe('complete');
    expect(tenderStatus('cancelled', true)).toBe('complete');
  });

  const today = '2026-12-09';
  const work = { stage: 'under_way', overdue: false, statusPublished: false };
  const contract = { completed: false, plannedCompletion: '2027-06-30', actualEnd: null };

  it('a completed contract has come to a close and met its completion', () => {
    expect(contractState({ ...contract, completed: true }, work, today)).toEqual({ status: 'terminated', milestone: 'met', terminatedEarly: false });
    expect(contractState(contract, { ...work, stage: 'completed' }, today).milestone).toBe('met');
  });

  it('a contract the tender notice calls terminated ended early', () => {
    expect(contractState(contract, { ...work, stage: 'cancelled' }, today)).toEqual({ status: 'terminated', milestone: null, terminatedEarly: true });
  });

  it('overdue only where a current status says unfinished', () => {
    expect(contractState(contract, { ...work, overdue: true, statusPublished: true }, today)).toMatchObject({ status: 'active', milestone: 'notMet' });
    expect(contractState({ ...contract, plannedCompletion: '2026-01-01' }, { ...work, statusPublished: true }, today)).toMatchObject({ status: 'active', milestone: 'scheduled' });
  });

  it('says nothing about a contract past its planned completion that no status speaks for', () => {
    expect(contractState({ ...contract, plannedCompletion: '2024-06-30' }, work, today)).toEqual({ status: null, milestone: null, terminatedEarly: false });
  });

  it('a contract still within its planned time is active', () => {
    expect(contractState(contract, work, today)).toMatchObject({ status: 'active', milestone: 'scheduled' });
    expect(contractState({ ...contract, plannedCompletion: null }, work, today)).toMatchObject({ status: 'active', milestone: null });
  });

  it('reads completion from the record, its eCMS line or its certificate', () => {
    expect(contractCompleted('Completed', {})).toBe(true);
    expect(contractCompleted(null, { ecms: { status: 'Completed' } })).toBe(true);
    expect(contractCompleted(null, { experience_certificate: { status: 'Completed' } })).toBe(true);
    expect(contractCompleted('Ongoing', { ecms: { status: 'Ongoing' } })).toBe(false);
  });
});

describe('locations', () => {
  const kapasia = { placeId: 'U-166', tier: 'upazila' as const, nameEn: 'Kapasia', nameBn: 'কাপাসিয়া', districtNameEn: 'Gazipur' };
  const toke = { placeId: 'UN-3489', tier: 'union' as const, nameEn: 'Toke', nameBn: 'টোক', districtNameEn: 'Gazipur' };
  const gazipur = { placeId: 'D-33', tier: 'district' as const, nameEn: 'Gazipur', nameBn: 'গাজীপুর', districtNameEn: null };
  const row = (seq: number, precision: OcdsWorkPlace['precision'], place: OcdsWorkPlace['place'], geometry: OcdsWorkPlace['geometry'] = null, roadCode: string | null = null): OcdsWorkPlace => ({
    seq,
    precision,
    place,
    geometry,
    roadCode,
  });

  it('groups by precision, most precise first, and never places a P6 work', () => {
    const groups = locationGroups([row(1, 4, kapasia), row(2, 1, toke, { type: 'Point', coordinates: [90.5, 24.1] }), row(3, 6, null), row(4, 4, kapasia)]);
    expect(groups.map((g) => g.map((p) => p.seq))).toEqual([[2], [1, 4]]);
    expect(locationGroups([row(1, 6, null)])).toEqual([]);
  });

  it('an area is a gazetteer entry with words, never a point', () => {
    const loc = locationOf([row(1, 4, kapasia)]);
    expect(loc).toEqual({
      description: 'Somewhere in this upazila (DeshMap precision P4): Kapasia Upazila, Gazipur District',
      gazetteer: { scheme: 'DESHMAP', identifiers: ['U-166'] },
    });
    expect(locationOf([row(1, 5, gazipur)])?.description).toBe('Somewhere in this district (DeshMap precision P5): Gazipur District');
  });

  it('an exact place is a point (or points), with the place it lies in', () => {
    expect(locationOf([row(1, 1, toke, { type: 'Point', coordinates: [90.5, 24.1] })])).toEqual({
      description: 'Exact place (DeshMap precision P1): in Toke Union, Gazipur District',
      geometry: { type: 'Point', coordinates: [90.5, 24.1] },
      gazetteer: { scheme: 'DESHMAP', identifiers: ['UN-3489'] },
    });
    const two = locationOf([row(1, 1, toke, { type: 'Point', coordinates: [90.5, 24.1] }), row(2, 1, toke, { type: 'Point', coordinates: [90.6, 24.2] })]);
    expect(two?.geometry).toEqual({ type: 'MultiPoint', coordinates: [[90.5, 24.1], [90.6, 24.2]] });
    expect(two?.gazetteer?.identifiers).toEqual(['UN-3489']);
  });

  it('a road is its line, its LGED code and the place it runs in', () => {
    const line = [[90.1, 24.0], [90.2, 24.1]];
    const loc = locationOf([row(1, 2, kapasia, { type: 'MultiLineString', coordinates: [line] }, '333325073')]);
    expect(loc?.geometry).toEqual({ type: 'LineString', coordinates: line });
    expect(loc?.description).toBe('On this road (DeshMap precision P2): LGED road 333325073, in Kapasia Upazila, Gazipur District');
    const two = locationOf([
      row(1, 2, kapasia, { type: 'MultiLineString', coordinates: [line] }, '1'),
      row(2, 2, kapasia, { type: 'MultiLineString', coordinates: [line, line] }, '2'),
    ]);
    expect(two?.geometry).toEqual({ type: 'MultiLineString', coordinates: [line, line, line] });
  });

  it('names an RHD road number as RHD’s, not LGED’s (card K7; its line stays out of the file)', () => {
    const loc = locationOf([row(1, 2, kapasia, null, 'N3')]);
    expect(loc?.geometry).toBeUndefined();
    expect(loc?.description).toBe('On this road (DeshMap precision P2): RHD road N3, in Kapasia Upazila, Gazipur District');
    expect(RHD_ROAD_NO.test('Z1412')).toBe(true);
    expect(RHD_ROAD_NO.test('N03')).toBe(false);
    expect(RHD_ROAD_NO.test('333325073')).toBe(false);
  });
});

describe('compact', () => {
  it('drops what is not known, deeply', () => {
    expect(compact({ a: 1, b: null, c: undefined, d: '', e: [], f: {}, g: { h: undefined }, i: [null, 0, { j: null }], k: false })).toEqual({ a: 1, i: [0], k: false });
  });
});
