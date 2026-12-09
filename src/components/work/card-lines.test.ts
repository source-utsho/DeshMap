import { describe, expect, it } from 'vitest';
import { cardShowsPlace, cardTitleLine } from './card-lines';

const place = { placeId: 'U-166', tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'gazipur-kapasia' };

describe('cardTitleLine', () => {
  it('shows the official title under the plain headline', () => {
    expect(cardTitleLine({ title: 'Periodic Maintenance of Aral bazar - Aralia R&H Road' }, 'Road work in Kapasia upazila')).toBe(
      'Periodic Maintenance of Aral bazar - Aralia R&H Road',
    );
  });
  it('drops a title that only repeats the headline, or none', () => {
    expect(cardTitleLine({ title: 'Road  work in Kapasia upazila ' }, 'Road work in Kapasia upazila')).toBeNull();
    expect(cardTitleLine({ title: null }, 'Road work')).toBeNull();
    expect(cardTitleLine({ title: '  ' }, 'Road work')).toBeNull();
  });
});

describe('cardShowsPlace', () => {
  it('names the place unless it is the feed’s own', () => {
    expect(cardShowsPlace({ place }, undefined)).toBe(true);
    expect(cardShowsPlace({ place }, 'U-999')).toBe(true);
    expect(cardShowsPlace({ place }, 'U-166')).toBe(false);
    expect(cardShowsPlace({ place: null }, undefined)).toBe(false);
  });
});
