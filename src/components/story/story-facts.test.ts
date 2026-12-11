import { describe, expect, it } from 'vitest';
import type { WorkFull, WorkRecord } from '@/lib/data/works';
import type { PlaceRef } from '@/lib/data/types';
import { translator } from '@/lib/i18n/messages';
import { storyMoney, storyParts, whereFallback, type WhereFacts } from './story-facts';

function record(over: Partial<WorkRecord>): WorkRecord {
  return {
    recordId: 'C-1',
    kind: 'contract',
    sourceUrl: null,
    titleEn: 'Construction of road',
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
    tenderId: 'T-1',
    valueTaka: null,
    valueKind: null,
    detail: {},
    ...over,
  } as WorkRecord;
}

type MoneyInput = Parameters<typeof storyMoney>[0];

function work(over: Partial<MoneyInput> & { valueTaka?: string | null; valueKind?: WorkFull['card']['valueKind'] }): MoneyInput {
  const { valueTaka = null, valueKind = null, ...rest } = over;
  return {
    contractTaka: null,
    estimateTaka: null,
    records: [],
    counts: { records: 1, plans: 0, tenders: 0, contracts: 0 },
    card: { valueTaka, valueKind } as WorkFull['card'],
    ...rest,
  };
}

describe('storyParts', () => {
  it('leaves photos out unless there are some', () => {
    expect(storyParts(false)).toEqual(['what', 'money', 'timeline', 'who', 'where']);
    expect(storyParts(true)).toEqual(['what', 'money', 'timeline', 'who', 'photos', 'where']);
  });
});

describe('storyMoney', () => {
  it('a signed contract with its comparable estimate', () => {
    const m = storyMoney(
      work({
        contractTaka: '9000000',
        estimateTaka: '10000000',
        records: [record({ kind: 'plan', recordId: 'P-1', tenderId: null }), record({ kind: 'contract', tenderId: 'T-1' })],
        counts: { records: 2, plans: 1, tenders: 0, contracts: 1 },
      }),
    );
    expect(m.contract).toBe(9_000_000);
    expect(m.estimate).toBe(10_000_000);
    expect(m.value).toBeNull();
    expect(m.difference).toBeCloseTo(-0.1);
  });

  it('no contract: the work’s own value and what it is', () => {
    const m = storyMoney(work({ estimateTaka: '5000000', valueTaka: '5000000', valueKind: 'estimate' }));
    expect(m.contract).toBeNull();
    expect(m.estimate).toBeNull();
    expect(m.value).toBe(5_000_000);
    expect(m.valueKind).toBe('estimate');
    expect(m.difference).toBeNull();
    expect(m.printed).toBeNull();
  });

  it('an award printed only in US dollars is said as printed, never converted', () => {
    const m = storyMoney(work({ records: [record({ kind: 'wb_contract', detail: { amount_usd: '2548503.35' } } as Partial<WorkRecord>)] }));
    expect(m.value).toBeNull();
    expect(m.printed).toEqual({ amount: 2548503.35, currency: 'USD' });
    expect(m.inLetter).toBe(false);
  });

  it('an amount only in the award letter', () => {
    const m = storyMoney(work({ records: [record({ kind: 'bppa_noa', detail: { letter_value_as_read: '1200000' } } as Partial<WorkRecord>)] }));
    expect(m.printed).toBeNull();
    expect(m.inLetter).toBe(true);
  });

  it('two tenders’ contracts are not set against one estimate', () => {
    const m = storyMoney(
      work({
        contractTaka: '9000000',
        estimateTaka: '10000000',
        records: [record({ recordId: 'C-1', tenderId: 'T-1' }), record({ recordId: 'C-2', tenderId: 'T-2' })],
        counts: { records: 2, plans: 0, tenders: 0, contracts: 2 },
      }),
    );
    expect(m.difference).toBeNull();
    expect(m.contracts).toBe(2);
  });
});

describe('whereFallback: the last part is never empty', () => {
  const shibganj: PlaceRef = { placeId: 'U-1', tier: 'upazila', nameBn: 'শিবগঞ্জ', nameEn: 'Shibganj', slug: 'shibganj' };
  const bogura: PlaceRef = { placeId: 'D-1', tier: 'district', nameBn: 'বগুড়া', nameEn: 'Bogura', slug: 'bogura' };
  const none: WhereFacts = { drawing: null, citizenPin: false, placeSource: null, purchase: false, unplacedReason: null, officeDistrict: null, printedDistrict: null, writtenPlace: null };
  const bn = translator('bn');
  const en = translator('en');

  it('an area: the small map’s honest sentence (somewhere in the upazila, the exact place not published)', () => {
    const lines = whereFallback({ ...none, drawing: { precision: 4, frame: shibganj, places: [shibganj] } }, 'bn', bn);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('প্রকাশিত হয়নি');
    expect(lines[0]).toContain('শিবগঞ্জ');
    expect(whereFallback({ ...none, drawing: { precision: 4, frame: shibganj, places: [shibganj] } }, 'en', en)[0]).toMatch(/Shibganj/);
  });
  it('nothing drawn: why not, the office’s district and what the record writes', () => {
    const lines = whereFallback({ ...none, officeDistrict: bogura, writtenPlace: 'Motijheel Thana Dhaka' }, 'en', en);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/could not tell/);
    expect(lines[0]).toMatch(/Bogura/);
    expect(lines[1]).toContain('Motijheel Thana Dhaka');
    expect(whereFallback(none, 'bn', bn)).toHaveLength(1);
    expect(whereFallback(none, 'bn', bn)[0].length).toBeGreaterThan(10);
  });
  it('a purchase with nothing drawn says a purchase is not drawn, never "place not known"', () => {
    expect(whereFallback({ ...none, purchase: true }, 'en', en)).toEqual(['A purchase is not drawn on the map.']);
  });
  it('never invents a place: an unread new tender says so', () => {
    expect(whereFallback({ ...none, unplacedReason: 'not_read_yet' }, 'en', en)[0]).toMatch(/has not read where it is yet/);
  });
});
