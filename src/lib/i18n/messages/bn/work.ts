// The work page (docs/SPEC.md §3) and the pieces of a work shown elsewhere (indicators).
// Owner: the work-page session. Indicator facts are worded neutrally (CLAUDE.md "Indicators are not accusations").

export const work = {
  'title.original': 'মূল শিরোনাম',
  'records.heading': 'এই কাজের সরকারি রেকর্ড',
  'party.firm': 'প্রতিষ্ঠান',
  'party.office': 'অফিস',
  'places.heading': 'কোথায়',

  'indicators.heading': 'লক্ষ করার মতো তথ্য',
  'indicator.single_bidder': 'এই টেন্ডারে {n}টি দর জমা পড়েছে।',
  'indicator.overdue': 'কাজটি {due} শেষ হওয়ার কথা ছিল। {n} দিন পরেও এটি শেষ দেখানো হয়নি।',
  'indicator.far_from_estimate.more': 'চুক্তির মূল্য {contract}, আনুমানিক খরচ ছিল {estimate} — {share} বেশি।',
  'indicator.far_from_estimate.less': 'চুক্তির মূল্য {contract}, আনুমানিক খরচ ছিল {estimate} — {share} কম।',
  'indicator.dominant_firm': '{year} অর্থবছরে এই অফিসের {n}টি চুক্তির মোট মূল্যের {share} একটি প্রতিষ্ঠান পেয়েছে।',
  'indicator.source': 'যে রেকর্ড থেকে: {id}',
} as const satisfies Record<string, string>;
