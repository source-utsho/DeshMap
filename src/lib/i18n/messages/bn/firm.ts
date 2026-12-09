// The firm page (docs/SPEC.md §5). Owner: the place/firm/office session.

export const firm = {
  'meta.description': '{name}: {contracts}টি সরকারি চুক্তি, মোট {taka}। কোথায় কাজ করে, কোন অফিসের জন্য, কাজগুলো কোন অবস্থায়।',
  'kind': 'ঠিকাদার প্রতিষ্ঠান',
  'address': 'ঠিকানা',
  'account': 'e-GP অ্যাকাউন্ট নম্বর',

  'stats.contracts': 'সরকারি চুক্তি',
  'stats.total': 'মোট চুক্তিমূল্য',
  'stats.period': 'চুক্তি সই হয়েছে',
  'stats.periodValue': '{from} থেকে {to}',
  'stats.offices': 'যত অফিসের জন্য',
  'stats.districts': 'যত জেলায়',

  'debar.heading': 'নিষিদ্ধ তালিকা',
  'debar.debarred': 'e-GP-র নিষিদ্ধ তালিকায় এখন এই নামের একটি প্রতিষ্ঠান আছে।',
  'debar.nameInForce': 'e-GP-র নিষিদ্ধ তালিকায় এখন এই নামের একটি প্রতিষ্ঠান আছে, তবে সেটি এই প্রতিষ্ঠানই কি না নিশ্চিত নয়।',
  'debar.past': 'এই নামের একটি প্রতিষ্ঠান আগে e-GP-র নিষিদ্ধ তালিকায় ছিল; এখন নেই।',
  'debar.none': 'e-GP-র নিষিদ্ধ তালিকায় এই নাম পাওয়া যায়নি।',
  'debar.period': '{from} থেকে {to}',
  'debar.listedBy': 'তালিকাভুক্ত করেছে: {by}',
  'debar.matchDistrict': 'নাম মিলেছে, ঠিকানার জেলাও মিলেছে।',
  'debar.matchName': 'শুধু নাম মিলেছে, ঠিকানার জেলা মেলেনি।',
  'debar.unique': 'এই নামে আর কোনো প্রতিষ্ঠান নেই।',
  'debar.others': 'এই নামে আরও {n}টি প্রতিষ্ঠান আছে।',
  'debar.note': 'তালিকায় অ্যাকাউন্ট নম্বর থাকে না, তাই মেলানো হয় নাম দিয়ে। এটি প্রকাশিত তথ্য, কোনো অনিয়মের প্রমাণ নয়।',
  'debar.entries': 'তালিকার সব উল্লেখ ({n}টি)',
  'debar.inForce': 'এখন বলবৎ',
  'debar.ended': 'শেষ হয়েছে',
  'debar.listedAs': 'তালিকায় নাম',
  'debar.listedAddress': 'তালিকায় ঠিকানা',
  'debar.by': 'যে দপ্তর তালিকাভুক্ত করেছে',
  'debar.reason': 'কারণ (যেমন লেখা আছে)',
  'debar.source': 'e-GP-র নিষিদ্ধ তালিকা দেখুন',

  'stages.heading': 'চুক্তিগুলো এখন কোন অবস্থায়',
  'stages.note': 'প্রতিটি চুক্তি তার কাজের অবস্থা ধরে, সব বছর মিলিয়ে।',
  'stages.onTime': 'শেষ হওয়া যে চুক্তিগুলোর দুটি তারিখই প্রকাশিত: {onTime}টি সময়মতো, {late}টি দেরিতে শেষ।',

  'years.heading': 'বছর ধরে চুক্তি',
  'years.note': 'চুক্তি সইয়ের অর্থবছর ধরে (জুলাই থেকে জুন)।',

  'where.heading': 'কোথায় কাজ করে',
  'where.note': 'প্রতিটি চুক্তির কাজ যে জেলায়, সেই জেলা ধরে।',
  'where.mapLabel': 'যে জেলাগুলোতে এই প্রতিষ্ঠানের কাজ আছে',
  'where.unplaced': '{n}টি চুক্তির কাজের জায়গা রেকর্ড থেকে বোঝা যায়নি।',
  'where.more': 'আরও {n}টি জেলা',

  'offices.heading': 'কোন অফিসের জন্য কাজ করে',
  'offices.note': 'চুক্তিমূল্য ধরে, সব বছর মিলিয়ে। মোট {n}টি অফিস।',

  'dominant.heading': 'লক্ষ করার মতো তথ্য',
  'dominant.fact': '{year} অর্থবছরে {office}-এর মোট চুক্তিমূল্যের {share} এই প্রতিষ্ঠান পেয়েছে ({firmContracts}টি চুক্তি, অফিসের মোট {officeContracts}টির মধ্যে)।',
  'dominant.source': 'যে চুক্তি থেকে হিসাব',
  'dominant.more': 'আরও {n}টি অর্থবছর বা অফিস',

  'works.heading': 'এই প্রতিষ্ঠানের কাজ',
  'works.note': 'যে কাজগুলোর বড় চুক্তিটি এই প্রতিষ্ঠানের, নতুনগুলো আগে।',
} as const satisfies Record<string, string>;
