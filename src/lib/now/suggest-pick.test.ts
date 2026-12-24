import { describe, expect, it } from 'vitest';
import { groupAll, pickRow, reasonOf, rowOrder, suggestionKey, workPageName, SUGGEST_ROW, type FirmSuggestion, type OfficeSuggestion, type PlaceSuggestion, type SuggestAnswer, type Suggestion, type WorkSuggestion } from './suggest-pick';

const place = (id: string, tier: 'upazila' | 'district', nWorks: number): PlaceSuggestion => ({ kind: 'place', id, tier, nameBn: id, nameEn: id, nWorks });
const office = (id: string, nWorks: number): OfficeSuggestion => ({ kind: 'office', id, name: `Office ${id}`, nWorks });
const firm = (id: string, nContracts: number): FirmSuggestion => ({ kind: 'firm', id, name: `Firm ${id}`, nContracts });
const work = (id: string, valueTaka: string): WorkSuggestion => ({ kind: 'work', id, headlineBn: null, headlineEn: `Work ${id}`, title: null, valueTaka, valueKind: 'contract' });

const answer: SuggestAnswer = {
  placeId: 'U-1',
  area: 'upazila',
  places: [place('U-1', 'upazila', 420), place('D-1', 'district', 9000)],
  offices: [office('11', 40), office('12', 30), office('13', 20)],
  firms: [firm('21', 12), firm('22', 9)],
  works: [work('C-31', '120000000'), work('C-32', '90000000')],
};

const keys = (list: readonly Suggestion[]) => list.map(suggestionKey);

describe('rowOrder', () => {
  it('takes one of each kind in turn: places, offices, firms, works', () => {
    expect(keys(rowOrder(answer))).toEqual(['place:U-1', 'office:11', 'firm:21', 'work:C-31', 'place:D-1', 'office:12', 'firm:22', 'work:C-32', 'office:13']);
  });
});

describe('pickRow', () => {
  const order = keys(rowOrder(answer));

  it('shows six, none of them followed', () => {
    const row = pickRow(order, new Set(['office:11']), []);
    expect(row).toHaveLength(SUGGEST_ROW);
    expect(row).not.toContain('office:11');
    expect(row).toEqual(['place:U-1', 'firm:21', 'work:C-31', 'place:D-1', 'office:12', 'firm:22']);
  });

  it('fills a freed slot in place with the next one, the others keep their places', () => {
    const before = pickRow(order, new Set(), []);
    expect(before).toEqual(order.slice(0, 6));
    const after = pickRow(order, new Set(['firm:21']), before);
    expect(after).toEqual(['place:U-1', 'office:11', 'firm:22', 'work:C-31', 'place:D-1', 'office:12']);
    // And again: the one after that.
    expect(pickRow(order, new Set(['firm:21', 'place:U-1']), after)).toEqual(['work:C-32', 'office:11', 'firm:22', 'work:C-31', 'place:D-1', 'office:12']);
  });

  it('shrinks when nothing is left to fill with, and is empty when all is followed', () => {
    expect(pickRow(order, new Set(order.slice(0, 5)), [])).toEqual(order.slice(5));
    expect(pickRow(order, new Set(order), order.slice(0, 6))).toEqual([]);
  });

  it('drops a slot whose page is no longer in the answer (another place on the map)', () => {
    expect(pickRow(['office:99'], new Set(), ['office:11', 'office:99'])).toEqual(['office:99']);
  });
});

describe('groupAll', () => {
  it('lists Places, Offices, Firms, Works in that order, without what is followed or an empty group', () => {
    const groups = groupAll({ ...answer, firms: [] }, new Set(['place:U-1']));
    expect(groups.map((g) => g.kind)).toEqual(['place', 'office', 'work']);
    expect(keys(groups[0].items)).toEqual(['place:D-1']);
  });
});

describe('reasonOf', () => {
  it('is a number from the record, said for the area the numbers cover', () => {
    expect(reasonOf(place('U-1', 'upazila', 420), 'upazila')).toEqual({ key: 'now.suggest.why.place', values: { n: 420 } });
    expect(reasonOf(office('11', 40), 'upazila')).toEqual({ key: 'now.suggest.why.office.upazila', values: { n: 40 } });
    expect(reasonOf(firm('21', 12), 'district')).toEqual({ key: 'now.suggest.why.firm.district', values: { n: 12 } });
    expect(reasonOf(office('11', 40), 'country')).toEqual({ key: 'now.suggest.why.office.country', values: { n: 40 } });
  });

  it('gives a work its value and what the value is', () => {
    expect(reasonOf(work('C-31', '120000000'), 'upazila')).toEqual({ key: 'now.suggest.why.work.contract', values: { taka: '120000000' } });
    const estimate: WorkSuggestion = { ...work('C-32', '5'), valueKind: 'estimate' };
    expect(reasonOf(estimate, 'upazila').key).toBe('now.suggest.why.work.estimate');
  });
});

describe('workPageName', () => {
  it('is the record’s own title when it has one, so two works of a place do not read alike', () => {
    expect(workPageName({ headlineBn: 'সরকারি কাজ', headlineEn: 'Government work', title: 'পদ্মা ব্যারেজ (১ম পর্যায়)' }, 'en')).toBe('পদ্মা ব্যারেজ (১ম পর্যায়)');
    expect(workPageName({ headlineBn: 'সরকারি কাজ', headlineEn: 'Government work', title: ' Rooppur Nuclear Power Plant ' }, 'bn')).toBe('Rooppur Nuclear Power Plant');
  });

  it('falls back to the plain headline, in the visitor’s language first', () => {
    expect(workPageName({ headlineBn: 'কাপাসিয়ায় রাস্তার কাজ', headlineEn: 'Road work in Kapasia', title: null }, 'bn')).toBe('কাপাসিয়ায় রাস্তার কাজ');
    expect(workPageName({ headlineBn: null, headlineEn: 'Road work in Kapasia', title: '  ' }, 'bn')).toBe('Road work in Kapasia');
  });

  it('is null when the record has no name at all', () => {
    expect(workPageName({ headlineBn: null, headlineEn: null, title: null }, 'en')).toBeNull();
  });
});
