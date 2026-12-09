// The office page (docs/SPEC.md §5). Owner: the place/firm/office session.

export const office = {
  'ministry': 'মন্ত্রণালয়',
  'organization': 'সংস্থা',
  'stats.works': 'মোট কাজ',
  'stats.total': 'মোট মূল্য',
  'works.heading': 'এই অফিসের কেনা কাজ',
} as const satisfies Record<string, string>;
