// Words used all over the product. Bangla is the source: its keys define what English must provide.
// Plain, everyday words (docs/DESIGN.md "Words"). Placeholders: {name}.

export const common = {
  'app.name': 'দেশম্যাপ',
  'app.tagline': 'আপনার এলাকার সরকারি কাজ, এক মানচিত্রে',
  'app.description':
    'আপনার এলাকায় সরকার কী কাজের পরিকল্পনা করছে, কোনটির টেন্ডার চলছে, কোনটি চলছে আর কোনটি শেষ হয়েছে — সহজ বাংলায় দেখুন।',

  'action.close': 'বন্ধ করুন',
  'action.retry': 'আবার চেষ্টা করুন',
  'action.follow': 'অনুসরণ করুন',
  'action.share': 'শেয়ার করুন',
  'action.seeAll': 'সব দেখুন',
  'action.search': 'খুঁজুন',
  'action.viewSource': 'সরকারি পাতায় দেখুন',
  'action.back': 'ফিরে যান',

  'nav.backToMap': 'মানচিত্রে ফিরুন',
  'nav.home': 'দেশম্যাপের মানচিত্রে যান',
  'nav.about': 'দেশম্যাপ সম্পর্কে',
  'nav.data': 'তথ্যের উৎস',
  'nav.corrections': 'ভুল জানান',
  'nav.more': 'দেশম্যাপ সম্পর্কে আরও',
  'nav.privacy': 'গোপনীয়তা',
  'nav.terms': 'ব্যবহারের শর্ত',
  // Before the first send of a photo or report: the two pages that say what happens to it.
  'legal.beforeSend': 'পাঠালে আপনি এই নিয়ম মেনে নেন:',

  'sheet.handle': 'প্যানেল ওঠান বা নামান',
  'sheet.stop.peek': 'ছোট',
  'sheet.stop.half': 'অর্ধেক',
  'sheet.stop.full': 'পুরো পর্দা',
  'sheet.region': 'তথ্যের প্যানেল',

  'theme.switch': 'চেহারা বদলান',
  'theme.auto': 'ফোনের মতো',
  'theme.light': 'আলো',
  'theme.dark': 'অন্ধকার',

  'toast.dismiss': 'বার্তা সরান',

  'count.works': '{n}টি কাজ',
  'synced.at': 'সর্বশেষ মিলিয়ে দেখা: {when}',
  'place.trail': 'এলাকা',
  'recordId': 'রেকর্ড নম্বর',

  // One page header (network step 1, docs/specs/network-1-pages-feed): what kind of page it is,
  // the line under it (SPEC §5; exact words), the follower count from 5 up.
  'page.kind.work': 'সরকারি কাজ',
  'page.kind.place': 'এলাকা',
  'page.kind.firm': 'ঠিকাদার প্রতিষ্ঠান',
  'page.kind.office': 'সরকারি ক্রয়কারী অফিস',
  'page.record': 'এই পাতা সরকারি নথি থেকে তৈরি।',
  'page.record.office': 'এই পাতা সরকারি নথি থেকে তৈরি। এই অফিস এটি চালায় না।',
  'page.record.firm': 'এই পাতা সরকারি নথি থেকে তৈরি। এই প্রতিষ্ঠান এটি চালায় না।',
  'page.followers': 'অনুসরণকারী {n} জন',
  'page.actions': 'এই পাতা অনুসরণ বা শেয়ার করুন',

  'stub.title': 'এই পাতাটি তৈরি হচ্ছে',
  'stub.body': 'পুরো পাতাটি শিগগিরই আসছে। এখন যতটুকু তৈরি, তা নিচে দেখানো হলো।',

  'error.title': 'পাতাটি দেখানো যায়নি',
  'error.body': 'কিছু একটা ঠিকমতো কাজ করেনি। আবার চেষ্টা করুন, অথবা মানচিত্রে ফিরে যান।',
  'error.offline': 'ইন্টারনেট নেই। এই অংশটি এখনো এই ডিভাইসে সংরক্ষিত হয়নি; ইন্টারনেট ফিরলে আবার চেষ্টা করুন।',
  'error.retry': 'আবার চেষ্টা করুন',
  'error.home': 'মানচিত্রে ফিরে যান',
  'error.part': 'এটি খোলা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চাপুন।',
  'notFound.title': 'পাতাটি পাওয়া যায়নি',
  'notFound.body': 'ঠিকানাটি ভুল হতে পারে, অথবা পাতাটি সরিয়ে নেওয়া হয়েছে।',
  'notFound.home': 'মানচিত্রে ফিরে যান',
  'notFound.search': 'নাম বা নম্বর দিয়ে খুঁজুন: এলাকা, কাজ, টেন্ডার নম্বর',
  'notFound.searchButton': 'খুঁজুন',

  'styleguide.title': 'নকশার নমুনা',
  'styleguide.intro':
    'দেশম্যাপের সব উপাদান, সব অবস্থায়। এখানকার কাজ, টাকা ও তারিখ শুধু নমুনা — আসল তথ্য নয়।',
  'styleguide.sample': 'নমুনা',
} as const satisfies Record<string, string>;
