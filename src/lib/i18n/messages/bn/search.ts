// Search: the overlay on the map and the /search page (docs/SPEC.md §6). Owner: the search session.

export const search = {
  'placeholder': 'এলাকা বা কাজ খুঁজুন',
  'title': 'খুঁজুন',
  'label': 'এলাকা, কাজ, টেন্ডার নম্বর, প্রতিষ্ঠান বা অফিসের নাম',
  'submit': 'খুঁজুন',
  'hint': 'এলাকা, কাজ, টেন্ডার নম্বর, প্রতিষ্ঠান বা অফিসের নাম লিখুন।',
  'hint.scripts': 'বাংলা বা ইংরেজি, পুরোনো বা নতুন বানান — যেভাবে জানেন সেভাবে লিখুন।',
  'none': '“{q}” লিখে কিছু পাওয়া যায়নি।',
  'none.tips': 'বানানটা আরেকবার দেখুন, নামটা বাংলা বা ইংরেজিতে লিখে দেখুন, কিংবা টেন্ডার নম্বর দিন।',
  'suggest': 'আপনি কি এটি খুঁজছেন?',

  'group.place': 'এলাকা',
  'group.work': 'কাজ',
  'group.firm': 'প্রতিষ্ঠান',
  'group.office': 'অফিস',
  'group.all': 'সব',

  'back': 'মানচিত্রে ফিরে যান',
  'clear': 'লেখা মুছুন',
  'seeAll': '“{q}”-এর সব ফলাফল দেখুন',
  'loading': 'খোঁজা হচ্ছে…',
  'results': '{n}টি ফলাফল',
  'error': 'খোঁজা গেল না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  'offline': 'ইন্টারনেট সংযোগ নেই। খুঁজতে সংযোগ লাগবে।',
  'tooShort': 'আরও একটু লিখুন।',

  'recent.title': 'সাম্প্রতিক খোঁজ',
  'recent.clear': 'সব মুছুন',
  'recent.remove': '“{label}” তালিকা থেকে মুছুন',
  'recent.note': 'এই তালিকা শুধু এই ফোনে থাকে।',
  'examples.title': 'যেমন',
  'examples.1': 'কাপাসিয়া',
  'examples.2': 'সাভার রাস্তা',
  'examples.3': 'কুমিল্লা স্কুল',

  'place.openTenders': '{n}টি খোলা টেন্ডার',
  'place.alsoWritten': '“{name}” নামেও লেখা হয়',
  'firm.contracts': '{n}টি চুক্তি',

  'exact.tender': 'টেন্ডার নম্বর {id}',
  'exact.record': 'রেকর্ড {id}',

  'intent.works': '{place} {type} কাজ',
  'intent.open': '{place} খোলা টেন্ডার',
  'intent.openType': '{place} {type} খোলা টেন্ডার',
  'intent.underWay': '{place} চলমান কাজ',
  'intent.underWayType': '{place} চলমান {type} কাজ',
  'intent.completed': '{place} শেষ হওয়া কাজ',
  'intent.completedType': '{place} শেষ হওয়া {type} কাজ',

  'works.count': '{n}টি কাজ মিলেছে',
  'works.countMore': '{n}টিরও বেশি কাজ মিলেছে',
  'works.many': 'অনেক কাজে এই শব্দগুলো আছে। এখানে নতুনগুলো আগে। এলাকার নাম যোগ করলে খোঁজ ছোট হবে, যেমন “{q} কাপাসিয়া”।',
  'works.order': 'খোলা টেন্ডার আগে, তারপর চলমান, পরিকল্পনায় ও শেষ হওয়া কাজ; নতুনগুলো আগে।',
  'works.more': 'আরও কাজ দেখুন',
  'works.prev': 'আগের কাজগুলো',
  'works.page': 'পাতা {page}',
  // Search shows five pages of works at most (card ND1).
  'works.ended': 'আরও কাজ আছে। দেখতে খোঁজার কথায় একটি জায়গা বা কাজের ধরন যোগ করুন।',
  'title.matched': 'সরকারি শিরোনাম',
} as const satisfies Record<string, string>;
