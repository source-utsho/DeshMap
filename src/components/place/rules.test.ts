import { describe, expect, it } from 'vitest';
import type { PlaceSummary } from '@/lib/data';
import { translator } from '@/lib/i18n/messages';
import { childMeasure, childValue, groupByTier, orderStages, ordinal, ownPrecision, placementFacts, rankSentence, stageCountsFromStats } from './rules';

describe('stage counts', () => {
  it('splits under way into under way, overdue and completion not published, adding up to the same total', () => {
    const rows = [
      { key: 'under_way', n: 1453, nOverdue: 1, nCompletionUnpublished: 1385 },
      { key: 'completed', n: 436, nOverdue: 0, nCompletionUnpublished: 0 },
      { key: 'planned', n: 571, nOverdue: 0, nCompletionUnpublished: 0 },
      { key: 'tender_open', n: 7, nOverdue: 0, nCompletionUnpublished: 0 },
      { key: 'cancelled', n: 0, nOverdue: 0, nCompletionUnpublished: 0 },
    ];
    const counts = stageCountsFromStats(rows);
    expect(counts).toEqual([
      { stage: 'planned', n: 571 },
      { stage: 'tender_open', n: 7 },
      { stage: 'under_way', n: 67 },
      { stage: 'overdue', n: 1 },
      { stage: 'completion_unpublished', n: 1385 },
      { stage: 'completed', n: 436 },
    ]);
    expect(counts.reduce((s, c) => s + c.n, 0)).toBe(rows.reduce((s, r) => s + r.n, 0));
  });

  it('ignores what is not a stage and orders what is', () => {
    expect(stageCountsFromStats([{ key: 'nonsense', n: 3, nOverdue: 0, nCompletionUnpublished: 0 }])).toEqual([]);
    expect(orderStages([{ stage: 'completed', n: 2 }, { stage: 'planned', n: 1 }, { stage: 'completed', n: 1 }])).toEqual([
      { stage: 'planned', n: 1 },
      { stage: 'completed', n: 3 },
    ]);
  });
});

describe('ordinal', () => {
  it('writes Bangla ordinals the way they are said', () => {
    expect([1, 2, 3, 4, 5, 6, 10, 11, 22].map((n) => ordinal(n, 'bn'))).toEqual(['১ম', '২য়', '৩য়', '৪র্থ', '৫ম', '৬ষ্ঠ', '১০ম', '১১তম', '২২তম']);
  });

  it('writes English ordinals, teens included', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map((n) => ordinal(n, 'en'))).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
  });
});

describe('places inside', () => {
  it('groups by tier, main tier first, each group in rank order', () => {
    const groups = groupByTier([
      { id: 'cc', tier: 'city_corporation' as const, rankInParent: 1 },
      { id: 'b', tier: 'upazila' as const, rankInParent: 2 },
      { id: 'a', tier: 'upazila' as const, rankInParent: 1 },
      { id: 'c', tier: 'upazila' as const, rankInParent: null },
    ]);
    expect(groups.map((g) => g.tier)).toEqual(['upazila', 'city_corporation']);
    expect(groups[0].items.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });

  it('measures by taka per person when most have a population, else by last year’s taka', () => {
    const upazilas = [
      { takaPerPersonPrevFy: '4375.77', takaPrevFy: '1522359499' },
      { takaPerPersonPrevFy: '2715.66', takaPrevFy: '900' },
      { takaPerPersonPrevFy: null, takaPrevFy: '500' },
    ];
    expect(childMeasure(upazilas)).toBe('perPerson');
    expect(childValue(upazilas[0], 'perPerson')).toBeCloseTo(4375.77);
    expect(childValue(upazilas[2], 'perPerson')).toBeNull();
    const unions = [{ takaPerPersonPrevFy: null, takaPrevFy: '35229850' }, { takaPerPersonPrevFy: null, takaPrevFy: '0' }];
    expect(childMeasure(unions)).toBe('takaPrevFy');
    expect(childValue(unions[1], 'takaPrevFy')).toBe(0);
    expect(childMeasure([])).toBe('takaPrevFy');
  });
});

describe('placement', () => {
  it('knows how precisely a place’s own works are placed at worst', () => {
    expect(ownPrecision('union')).toBe(3);
    expect(ownPrecision('upazila')).toBe(4);
    expect(ownPrecision('pourashava')).toBe(4);
    expect(ownPrecision('district')).toBe(5);
    expect(ownPrecision('division')).toBe(5);
    expect(ownPrecision('national')).toBe(6);
  });

  it('counts the works known no more precisely than the place itself', () => {
    const kapasia = [
      { precision: 1 as const, n: 217 },
      { precision: 2 as const, n: 172 },
      { precision: 3 as const, n: 125 },
      { precision: 4 as const, n: 1968 },
    ];
    const facts = placementFacts('upazila', kapasia);
    expect(facts).toMatchObject({ total: 2482, vague: 1968, precision: 4 });
    expect(facts.share).toBeCloseTo(0.793, 3);
    expect(placementFacts('national', [{ precision: 4, n: 3 }, { precision: 6, n: 1 }])).toMatchObject({ vague: 1, share: 0.25 });
    expect(placementFacts('union', [])).toMatchObject({ total: 0, vague: 0, share: 0 });
  });
});

// Review round 7: rank() gave every union at Tk 0 the rank after the one with money ("2nd of 10").
describe('the rank sentence', () => {
  const parent = { placeId: 'U-118', tier: 'upazila' as const, nameBn: 'রায়পুর', nameEn: 'Raipur', slug: 'lakshmipur-raipur' };
  const summary = (over: Partial<PlaceSummary>): PlaceSummary =>
    ({ prevFiscalYear: '2025-26', takaPrevFy: '995687', rankInParent: 1, nSiblings: 10, nSiblingsLeftOut: 0, nTiedInParent: 0, ...over }) as PlaceSummary;
  const en = translator('en');
  const bn = translator('bn');

  it('ranks a place with money that year', () => {
    expect(rankSentence({ tier: 'union' }, summary({}), parent, 'en', en, false)).toBe('1st of 10 unions in Raipur Upazila, by value in fiscal year 2025-26.');
  });
  it('does not rank a place with nothing that year, and says why', () => {
    const keroa = summary({ takaPrevFy: '0', rankInParent: null });
    expect(rankSentence({ tier: 'union' }, keroa, parent, 'en', en, false)).toBe(
      'No works with a value in fiscal year 2025-26, so it is not ranked among the 10 unions in Raipur Upazila.',
    );
    expect(rankSentence({ tier: 'union' }, keroa, parent, 'bn', bn, false)).not.toMatch(/২য়/);
    expect(rankSentence({ tier: 'union' }, summary({ takaPrevFy: null, rankInParent: null }), parent, 'en', en, false)).toMatch(/^No works with a value/);
  });
  it('says a tie', () => {
    expect(rankSentence({ tier: 'union' }, summary({ rankInParent: 2, nTiedInParent: 1 }), parent, 'en', en, false)).toBe(
      '2nd of 10 unions in Raipur Upazila, by value in fiscal year 2025-26. (Tied with 1 other.)',
    );
    expect(rankSentence({ tier: 'union' }, summary({ rankInParent: 2, nTiedInParent: 3 }), parent, 'en', en, false)).toMatch(/Tied with 3 others/);
  });
  it('says nothing without siblings', () => {
    expect(rankSentence({ tier: 'union' }, summary({ nSiblings: 1 }), parent, 'en', en, false)).toBeNull();
  });
});
