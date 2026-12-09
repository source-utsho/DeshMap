// The place page (docs/SPEC.md §4). Owner: the place/firm/office session.

export const place = {
  'compare.thisPlace': 'এই এলাকা',
  'compare.parent': 'উপরের এলাকার মাঝামাঝি',
  'compare.national': 'সারা দেশের মাঝামাঝি',
  'compare.perPerson': 'জনপ্রতি',

  'stats.works': 'মোট কাজ',
  'stats.taka': 'মোট মূল্য',
  'stats.worksFy': 'এ অর্থবছরের কাজ',
  'stats.takaFy': 'এ অর্থবছরের মূল্য',
  'stats.fy': '{year} অর্থবছর',
  'children.heading': 'ভেতরের এলাকা',
} as const satisfies Record<string, string>;
