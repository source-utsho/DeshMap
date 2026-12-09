// Bangla is the source dictionary: its keys define what every other language must provide.
// Plain, everyday words (docs/DESIGN.md "Words"). Placeholders: {name}.

export const bn = {
  'app.name': 'দেশম্যাপ',
  'app.tagline': 'আপনার এলাকার সরকারি কাজ, এক মানচিত্রে',
  'app.description':
    'আপনার এলাকায় সরকার কী কাজের পরিকল্পনা করছে, কোনটির টেন্ডার চলছে, কোনটি চলছে আর কোনটি শেষ হয়েছে — সহজ বাংলায় দেখুন।',

  'home.peek.title': 'আপনার এলাকার কাজ দেখুন',
  'home.peek.summary': '“আমার কাছে” চাপুন, বা এলাকার নাম লিখে খুঁজুন',
  'home.intro.heading': 'মানচিত্রে যা দেখবেন',
  'home.intro.body':
    'প্রতিটি সরকারি কাজ একটি ধাপে থাকে। রং আর চিহ্ন দেখে ধাপ চেনা যায়।',
  'home.precision.heading': 'কাজটি ঠিক কোথায়, তা কতটা জানা',
  'home.precision.body':
    'সঠিক জায়গা জানা থাকলে তবেই পিন বসে। না জানা থাকলে আমরা এলাকাটি দেখাই আর পরিষ্কার বলে দিই।',
  'home.data.pending': 'কাজের তথ্য এখনো এই মানচিত্রে যোগ হয়নি। শিগগিরই আসছে।',
  'home.settings.heading': 'ভাষা ও চেহারা',

  'action.nearMe': 'আমার কাছে',
  'action.search': 'খুঁজুন',
  'action.layers': 'স্তর ও বাছাই',
  'action.close': 'বন্ধ করুন',
  'action.retry': 'আবার চেষ্টা করুন',
  'action.follow': 'অনুসরণ করুন',
  'action.share': 'শেয়ার করুন',
  'action.seeAll': 'সব দেখুন',
  'action.howWorkedOut': 'এটি কীভাবে হিসাব করা হয়',
  'action.viewSource': 'সরকারি পাতায় দেখুন',

  'search.placeholder': 'এলাকা বা কাজ খুঁজুন',
  'search.soon': 'খোঁজার সুবিধা শিগগিরই চালু হবে।',
  'layers.soon': 'স্তর ও বাছাইয়ের সুবিধা শিগগিরই চালু হবে।',

  'nearMe.locating': 'আপনার অবস্থান খোঁজা হচ্ছে…',
  'nearMe.denied': 'অবস্থান পাওয়া যায়নি। এলাকার নাম লিখে খুঁজতে পারেন।',
  'nearMe.outside': 'আপনি বাংলাদেশের বাইরে আছেন বলে মনে হচ্ছে। এলাকার নাম লিখে খুঁজুন।',
  'nearMe.unsupported': 'এই ফোনে অবস্থান জানার সুবিধা নেই। এলাকার নাম লিখে খুঁজুন।',
  'nearMe.found': 'মানচিত্র আপনার কাছাকাছি আনা হয়েছে। আপনার অবস্থান এই ফোনেই থাকে।',

  'sheet.handle': 'প্যানেল ওঠান বা নামান',
  'sheet.stop.peek': 'ছোট',
  'sheet.stop.half': 'অর্ধেক',
  'sheet.stop.full': 'পুরো পর্দা',
  'sheet.region': 'তথ্যের প্যানেল',

  'map.label': 'বাংলাদেশের মানচিত্র',
  'map.loading': 'মানচিত্র আসছে…',
  'map.error': 'মানচিত্র দেখানো যাচ্ছে না। নিচের তালিকা থেকে সব তথ্য পড়া যাবে।',
  'map.attribution.osm': '© OpenStreetMap',
  'map.attribution.protomaps': 'Protomaps',
  'map.zoomIn': 'বড় করুন',
  'map.zoomOut': 'ছোট করুন',

  'lang.switch': 'ভাষা বদলান',
  'lang.bn': 'বাংলা',
  'lang.en': 'English',
  'theme.switch': 'চেহারা বদলান',
  'theme.auto': 'ফোনের মতো',
  'theme.light': 'আলো',
  'theme.dark': 'অন্ধকার',

  'offline.banner': 'ইন্টারনেট নেই — সংরক্ষিত তথ্য দেখানো হচ্ছে',
  'offline.bannerNoCopy': 'ইন্টারনেট নেই',
  'offline.page.title': 'এই পাতাটি এখনো সংরক্ষিত হয়নি',
  'offline.page.body':
    'ইন্টারনেট নেই। আগে খোলা পাতাগুলো ইন্টারনেট ছাড়াও দেখা যায়, কিন্তু এই পাতাটি এই ডিভাইসে এখনো খোলা হয়নি।',
  'offline.page.home': 'মানচিত্রে ফিরে যান',
  'toast.dismiss': 'বার্তা সরান',

  'money.notPublished': 'টাকার অঙ্ক প্রকাশিত নয়',
  'money.kind.estimate': 'আনুমানিক খরচ',
  'money.kind.contract': 'চুক্তির মূল্য',
  'money.kind.allocation': 'বরাদ্দ',
  'date.notPublished': 'তারিখ প্রকাশিত নয়',
  'timeline.notPublished': 'প্রকাশিত নয়',
  'count.works': '{n}টি কাজ',
  'synced.at': 'সর্বশেষ মিলিয়ে দেখা: {when}',

  'compare.thisPlace': 'এই এলাকা',
  'compare.parent': 'উপরের এলাকার মাঝামাঝি',
  'compare.national': 'সারা দেশের মাঝামাঝি',
  'compare.perPerson': 'জনপ্রতি',

  'indicator.disclaimer': 'এটি প্রকাশিত তথ্য থেকে পাওয়া একটি তথ্য, কোনো অনিয়মের প্রমাণ নয়।',

  'empty.noOpenTenders': 'এই ইউনিয়নে এখন কোনো খোলা টেন্ডার নেই।',
  'empty.seeUpazila': 'উপজেলার কাজ দেখুন',

  'notFound.title': 'পাতাটি পাওয়া যায়নি',
  'notFound.body': 'ঠিকানাটি ভুল হতে পারে, অথবা পাতাটি সরিয়ে নেওয়া হয়েছে।',
  'notFound.home': 'মানচিত্রে ফিরে যান',

  'styleguide.title': 'নকশার নমুনা',
  'styleguide.intro':
    'দেশম্যাপের সব উপাদান, সব অবস্থায়। এখানকার কাজ, টাকা ও তারিখ শুধু নমুনা — আসল তথ্য নয়।',
  'styleguide.sample': 'নমুনা',
} as const;

export type MessageKey = keyof typeof bn;
