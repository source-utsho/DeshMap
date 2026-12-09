// Search: the overlay on the map and the /search page (docs/SPEC.md §6). Owner: the search session.

export const search = {
  'placeholder': 'এলাকা বা কাজ খুঁজুন',
  'title': 'খুঁজুন',
  'label': 'এলাকা, কাজ, টেন্ডার নম্বর, প্রতিষ্ঠান বা অফিসের নাম',
  'submit': 'খুঁজুন',
  'hint': 'এলাকা, কাজ, টেন্ডার নম্বর, প্রতিষ্ঠান বা অফিসের নাম লিখুন।',
  'none': '“{q}” লিখে কিছু পাওয়া যায়নি।',
  'group.place': 'এলাকা',
  'group.work': 'কাজ',
  'group.firm': 'প্রতিষ্ঠান',
  'group.office': 'অফিস',
} as const satisfies Record<string, string>;
