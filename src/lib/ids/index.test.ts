import { describe, expect, it } from 'vitest';
import {
  firmPath,
  isPlaceId,
  officePath,
  parseNumericId,
  parsePlaceRef,
  placePath,
  slugify,
  workPath,
} from './index';
import { formatRecordId, isRecordId, parseRecordId } from './record';

describe('parseRecordId', () => {
  it('reads every kind of docs/DATA.md "Ids"', () => {
    expect(parseRecordId('T-1048576')).toEqual({ kind: 'tender', key: '1048576', id: 'T-1048576' });
    expect(parseRecordId('C-907694')?.kind).toBe('contract');
    expect(parseRecordId('P-2026')?.kind).toBe('plan');
    expect(parseRecordId('L-12c12403dc74')).toEqual({ kind: 'local_work', key: '12c12403dc74', id: 'L-12c12403dc74' });
    expect(parseRecordId('G-0b7c2f7e-3c5a-4a8e-9f1d-2b6c7d8e9f00')?.kind).toBe('project');
  });
  it('forgives what people type: case, spaces, Bangla digits, an encoded URL', () => {
    expect(parseRecordId(' t-1048576 ')?.id).toBe('T-1048576');
    expect(parseRecordId('T-১০৪৮৫৭৬')?.id).toBe('T-1048576');
    expect(parseRecordId('L-12C12403DC74')?.id).toBe('L-12c12403dc74');
    expect(parseRecordId('C%2D907694')?.id).toBe('C-907694');
  });
  it('reads the other sources of round 2, R1 (docs/DATA.md "Ids")', () => {
    expect(parseRecordId('A-224402300')).toEqual({ kind: 'adp_project', key: '224402300', id: 'A-224402300' });
    expect(parseRecordId('E-694031D835CE18E1C0555F60')?.id).toBe('E-694031d835ce18e1c0555f60');
    expect(parseRecordId('wn-op00100015')).toEqual({ kind: 'wb_award', key: 'OP00100015', id: 'WN-OP00100015' });
    expect(parseRecordId('WC-1878174')?.kind).toBe('wb_contract');
    expect(parseRecordId('B-12840')?.kind).toBe('bppa_award');
    expect(parseRecordId('BN-4003')?.kind).toBe('bppa_noa');
    expect(parseRecordId('MC-99d4607a5b992c4fc1460c76-1')?.kind).toBe('aiib_contract');
    expect(parseRecordId('MN-isdb-2059')?.kind).toBe('mdb_award');
    expect(parseRecordId('MN-aiib-7a48a9e451d06274bba60faf')?.kind).toBe('mdb_award');
    expect(parseRecordId('ER-1666')?.kind).toBe('aid_project');
    expect(parseRecordId('R-286')?.kind).toBe('relief_order');
    expect(parseRecordId('DL-476')?.kind).toBe('relief_local');
    expect(parseRecordId('AP-0123456789ab')?.kind).toBe('agency_project');
    expect(formatRecordId('bppa_noa', 4003)).toBe('BN-4003');
    expect(isRecordId('WN-OP00100015')).toBe(true);
  });
  it('rejects malformed keys of the new prefixes', () => {
    for (const bad of ['A-22440230', 'A-2244023001', 'E-694031d835ce', 'WN-100015', 'MC-99d4607a5b992c4fc1460c76', 'MN-adb-12', 'AP-0123', 'R-0', 'BN-', 'X-1', 'D-17', 'U-166']) {
      expect(parseRecordId(bad), bad).toBeNull();
    }
  });
  it('rejects anything else', () => {
    for (const bad of ['', 'T-', 'T-0', 'T-012', 'T-12a', 'X-12', 'T1048576', 'T-12345678901234567', 'L-12c1', 'G-123', 'C-907694;drop', '%E0%A4%A', null, undefined]) {
      expect(parseRecordId(bad as string), String(bad)).toBeNull();
    }
  });
  it('formats and recognises canonical ids', () => {
    expect(formatRecordId('tender', 1048576)).toBe('T-1048576');
    expect(formatRecordId('local_work', 'abc')).toBe('L-abc');
    expect(isRecordId('T-1048576')).toBe(true);
    expect(isRecordId('t-1048576')).toBe(false);
    expect(workPath('T-1048576')).toBe('/w/T-1048576');
  });
});

describe('parseNumericId', () => {
  it('accepts positive integers that fit a JavaScript number', () => {
    expect(parseNumericId('1016613')).toBe('1016613');
    expect(parseNumericId('4409085938171862')).toBe('4409085938171862');
    expect(parseNumericId('১০১৬৬১৩')).toBe('1016613');
  });
  it('rejects the rest', () => {
    for (const bad of ['', '0', '-5', '1.5', '01', '99999999999999999', '9007199254740993', 'abc', '12 34']) expect(parseNumericId(bad), bad).toBeNull();
  });
  it('builds firm and office paths', () => {
    expect(firmPath('1016613')).toBe('/firm/1016613');
    expect(officePath(42)).toBe('/office/42');
  });
});

describe('places', () => {
  it('tells place ids from slugs', () => {
    for (const id of ['BD', 'DIV-3', 'D-20', 'U-166', 'UN-3483', 'CC-dhaka_north', 'PS-BD10040999', 'PS-n-alfadanga', 'U-hBD100925']) {
      expect(isPlaceId(id), id).toBe(true);
      expect(parsePlaceRef(id), id).toEqual({ placeId: id });
    }
    expect(parsePlaceRef('gazipur-kapasia')).toEqual({ slug: 'gazipur-kapasia' });
    expect(parsePlaceRef('bangladesh')).toEqual({ slug: 'bangladesh' });
    for (const bad of ['', 'Gazipur', 'gazipur--kapasia', "x'; drop", 'কাপাসিয়া']) expect(parsePlaceRef(bad), bad).toBeNull();
  });
  it('links by slug when there is one', () => {
    expect(placePath({ placeId: 'U-166', slug: 'gazipur-kapasia' })).toBe('/place/gazipur-kapasia');
    expect(placePath({ placeId: 'U-166' })).toBe('/place/U-166');
  });
  it('slugifies like pub.place.slug', () => {
    expect(slugify("Cox's Bazar Sadar")).toBe('coxs-bazar-sadar');
    expect(slugify('  Dhaka North City Corporation ')).toBe('dhaka-north-city-corporation');
    expect(slugify('Chāndpur')).toBe('chandpur');
    expect(slugify('কাপাসিয়া')).toBe('');
  });
});
