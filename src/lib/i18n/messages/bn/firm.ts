// The firm page (docs/SPEC.md §5). Owner: the place/firm/office session.

export const firm = {
  'address': 'ঠিকানা',
  'stats.contracts': 'চুক্তি',
  'stats.total': 'মোট চুক্তিমূল্য',
  'stats.ongoing': 'চলছে',
  'stats.completed': 'শেষ হয়েছে',
  'works.heading': 'এই প্রতিষ্ঠানের কাজ',
} as const satisfies Record<string, string>;
