import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '@/lib/data/types';
import type { NamedResult, PlaceResult, SearchResponse } from '@/lib/search/types';
import { pagesFound } from './page-results';

const nothing: SearchResponse = { q: 'x', words: [], exact: null, intent: null, places: [], works: [], worksTotal: null, firms: [], offices: [], suggestions: [] };
const place = (placeId: string, tier: PlaceResult['tier'], nameBn: string, nameEn: string): PlaceResult => ({ placeId, tier, nameBn, nameEn, slug: 'x', matched: null, parent: null, district: null, nWorks: null, nTenderOpen: null });
const work = (recordId: string, headlineEn: string) => ({ recordId, workId: recordId, headlineBn: 'রাস্তার কাজ', headlineEn, title: 'T', stage: 'under_way' }) as WorkCardData;
const named = (id: string, name: string): NamedResult => ({ id, name, detail: null, n: 3 });
const pages = (data: Partial<SearchResponse>, lang: 'bn' | 'en' = 'en') => pagesFound({ ...nothing, ...data }, lang).map(({ page }) => `${page.kind}:${page.id} ${page.name}`);

describe('pagesFound', () => {
  it('names every page as its own header does, in the order of the map’s search', () => {
    const data = {
      places: [place('U-166', 'upazila', 'কাপাসিয়া', 'Kapasia')],
      works: [work('C-1', 'Road repair')],
      firms: [named('7', 'ABC Traders')],
      offices: [named('9', 'উপজেলা প্রকৌশলীর কার্যালয়')],
    };
    expect(pages(data).slice(0, 3)).toEqual(['place:U-166 Kapasia Upazila', 'work:C-1 Road repair', 'firm:7 ABC Traders']);
    expect(pages(data, 'bn')).toEqual(['place:U-166 কাপাসিয়া উপজেলা', 'work:C-1 রাস্তার কাজ', 'firm:7 ABC Traders', 'office:9 উপজেলা প্রকৌশলীর কার্যালয়']);
  });

  it('puts the work whose number was typed before the other works', () => {
    expect(pages({ exact: { via: 'tender', id: '1048576', go: true, work: work('T-1048576', 'A bridge') }, works: [work('C-1', 'Road repair')] })).toEqual(['work:T-1048576 A bridge', 'work:C-1 Road repair']);
  });

  it('offers a place that is only spelled alike when no place was found', () => {
    const alike = place('D-1', 'district', 'গাজীপুর', 'Gazipur');
    expect(pages({ suggestions: [alike] })).toEqual(['place:D-1 Gazipur District']);
    expect(pages({ places: [place('U-166', 'upazila', 'কাপাসিয়া', 'Kapasia')], suggestions: [alike] })).toEqual(['place:U-166 Kapasia Upazila']);
  });

  it('takes no shortcut to a filtered list for a page', () => {
    const country = { placeId: 'BD', tier: 'national' as const, nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', slug: 'bangladesh' };
    expect(pages({ intent: { place: country, type: 'road', stage: null, n: 5, href: '/place/BD?type=road' } })).toEqual([]);
  });
});
