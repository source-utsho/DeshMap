// The office page (docs/SPEC.md §5). Owner: the place/firm/office session.

export const office = {
  'meta.description': '{name}: {works}, মোট মূল্য {taka}। কী কেনে, কোন প্রতিষ্ঠানকে কাজ দেয়, কোথায় কাজ হয়।',
  'kind': 'সরকারি ক্রয়কারী অফিস',
  'ministry': 'মন্ত্রণালয়',
  'organization': 'সংস্থা',
  'district': 'অফিসের জেলা',
  'address': 'ঠিকানা',

  'stats.works': 'কেনা কাজ',
  'stats.total': 'মোট মূল্য',
  'stats.contracts': 'চুক্তি',
  'stats.contractTaka': 'মোট চুক্তিমূল্য',

  'stages.heading': 'কেনা কাজগুলো এখন কোন অবস্থায়',
  'stages.note': 'সব বছর মিলিয়ে।',

  'years.heading': 'বছর ধরে কেনা কাজ',
  'years.note': 'জুলাই থেকে জুন অর্থবছর; কাজের পরিকল্পনার বছর, তা না থাকলে চুক্তি বা টেন্ডারের বছর।',

  'firms.heading': 'যে প্রতিষ্ঠানগুলো বেশি কাজ পেয়েছে',
  'firms.note': 'চুক্তিমূল্য ধরে, সব বছর মিলিয়ে। মোট {n}টি প্রতিষ্ঠান।',
  'firms.none': 'এই অফিসের কোনো চুক্তির তথ্য নেই।',

  'where.heading': 'কোথায় কাজ হয়',
  'where.note': 'প্রতিটি কাজ যে জেলায়, সেই জেলা ধরে। অফিস এক জেলায় হলেও কাজ অন্য জেলায় হতে পারে।',
  'where.mapLabel': 'যে জেলাগুলোতে এই অফিসের কাজ আছে',
  'where.unplaced': '{n}টি কাজের জায়গা রেকর্ড থেকে বোঝা যায়নি।',
  'where.more': 'আরও {n}টি জেলা',

  'dominant.heading': 'লক্ষ করার মতো তথ্য',
  'dominant.fact': '{year} অর্থবছরে এই অফিসের মোট চুক্তিমূল্যের {share} পেয়েছে {firm} ({firmContracts}টি চুক্তি, মোট {officeContracts}টির মধ্যে)।',
  'dominant.source': 'যে চুক্তি থেকে হিসাব',
  'dominant.more': 'আরও {n}টি অর্থবছর বা প্রতিষ্ঠান',

  'works.heading': 'এই অফিসের কেনা কাজ',
  'works.note': 'সবচেয়ে সাম্প্রতিক অবস্থা আগে।',
} as const satisfies Record<string, string>;
