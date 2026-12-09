import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '@/lib/data/types';
import { amount, apiPath, workSummaryJson } from './shapes';

const card: WorkCardData = {
  workId: '1578148638897901',
  recordId: 'C-172680',
  headlineBn: 'ফুলতলা উপজেলায় পানি ও পয়ঃনিষ্কাশনের কাজ',
  headlineEn: 'Water and sanitation work in Phultala upazila',
  title: 'Construction of a drain',
  workType: 'water_sanitation',
  stage: 'completion_unpublished',
  valueTaka: '4895316.90',
  valueKind: 'contract',
  keyDate: '2025-12-31',
  place: { placeId: 'U-302', tier: 'upazila', nameBn: 'ফুলতলা', nameEn: 'Phultala', slug: 'khulna-phultala' },
  precision: 2,
  firm: { firmId: '1000926', name: 'Example Builders' },
  office: null,
};

describe('amount', () => {
  it('turns the database’s decimal strings into numbers of taka, and never invents one', () => {
    expect(amount('4895316.90')).toBe(4895316.9);
    expect(amount('0')).toBe(0);
    expect(amount(null)).toBeNull();
    expect(amount('')).toBeNull();
    expect(amount('n/a')).toBeNull();
  });
});

describe('workSummaryJson', () => {
  it('is the card’s facts, with the value as taka and links to itself, its page and its OCDS', () => {
    const json = workSummaryJson(card, 'https://deshmap.example');
    expect(json).toEqual({
      id: 'C-172680',
      workId: '1578148638897901',
      headline: { bn: card.headlineBn, en: card.headlineEn },
      title: 'Construction of a drain',
      workType: 'water_sanitation',
      stage: 'completion_unpublished',
      value: { amount: 4895316.9, currency: 'BDT', kind: 'contract' },
      keyDate: '2025-12-31',
      place: {
        id: 'U-302',
        tier: 'upazila',
        nameBn: 'ফুলতলা',
        nameEn: 'Phultala',
        slug: 'khulna-phultala',
        links: { self: 'https://deshmap.example/api/v1/places/U-302', html: 'https://deshmap.example/place/khulna-phultala' },
      },
      precision: 2,
      firm: { id: '1000926', name: 'Example Builders', links: { self: 'https://deshmap.example/api/v1/firms/1000926' } },
      office: null,
      links: {
        self: 'https://deshmap.example/api/v1/works/C-172680',
        html: 'https://deshmap.example/w/C-172680',
        ocds: 'https://deshmap.example/api/v1/ocds/releases/C-172680',
      },
    });
  });

  it('says an unpublished amount as null, not zero', () => {
    expect(workSummaryJson({ ...card, valueTaka: null, valueKind: null }, '').value).toBeNull();
  });

  it('encodes ids in paths', () => {
    expect(apiPath.place('CC-dhaka_north')).toBe('/api/v1/places/CC-dhaka_north');
    expect(apiPath.ocds('ocds-deshmap-P-1')).toBe('/api/v1/ocds/releases/ocds-deshmap-P-1');
  });
});
