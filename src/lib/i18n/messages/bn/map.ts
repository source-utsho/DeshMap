// The map route: the shell, near-me, the place picker, layers and filters, the legend, the sheet's
// country, place and work views.

export const map = {
  'action.nearMe': 'আমার কাছে',
  'action.layers': 'স্তর ও বাছাই',
  'action.layersOn': 'স্তর ও বাছাই — {n}টি বাছাই চালু',
  'action.skipToMap': 'তালিকা পেরিয়ে মানচিত্রে যান',

  // The first look, before a place is chosen.
  'home.peek.title': 'আপনার এলাকার কাজ দেখুন',
  'home.peek.summary': 'ওপরে ডানের গোল বোতাম চাপুন, বা খুঁজুন',
  // Wide screens: the round button sits beside the search pill and the sheet shows its own buttons right below (review round 4).
  'home.peek.summaryWide': 'নিচের বোতাম চাপুন, বা খুঁজুন',
  'home.cta.nearMe': 'কাছের কাজ দেখুন',
  'home.cta.pick': 'এলাকা বেছে নিন',
  'home.country.heading': 'সারা দেশে এখন',
  'home.intro.heading': 'মানচিত্রে যা দেখবেন',
  'home.intro.body': 'প্রতিটি সরকারি কাজ একটি ধাপে থাকে। রং আর চিহ্ন দেখে ধাপ চেনা যায়।',
  'home.precision.heading': 'কাজটি ঠিক কোথায়, তা কতটা জানা',
  'home.precision.body':
    'সঠিক জায়গা জানা থাকলে তবেই পিন বসে। না জানা থাকলে আমরা এলাকাটি দেখাই আর পরিষ্কার বলে দিই।',
  'home.settings.heading': 'ভাষা ও চেহারা',

  // How many works a place has now: the same number as its chip on the map.
  'now.works': 'এখন {n}টি কাজ',
  'now.worksChosen': 'বেছে নেওয়া {n}টি কাজ',
  'now.none': 'এখন কোনো কাজ চলছে না, টেন্ডারও খোলা নেই',
  'now.noneChosen': 'বেছে নেওয়া শর্তে কোনো কাজ নেই',
  'now.stage.tender_open': '{n}টি টেন্ডার খোলা',
  'now.stage.under_way': '{n}টি চলছে',
  'now.stage.overdue': '{n}টির সময় পেরিয়েছে',
  'now.stage.other': '{stage} {n}টি',
  'now.taka': 'মোট {taka}',
  'now.perPerson': 'জনপ্রতি {taka}',
  'now.explain': 'মানচিত্রের সংখ্যা আর নিচের তালিকা একই কাজ গোনে।',

  // A place chosen.
  'place.close': 'এলাকা বন্ধ করে সারা দেশ দেখুন',
  'place.page': 'এলাকার পুরো পাতা',
  'place.pageShort': 'এলাকার পাতা',
  'place.trail': 'এলাকার ওপরের ধাপগুলো',
  'place.country': 'বাংলাদেশ',
  'place.notFound': 'এই এলাকাটি পাওয়া যায়নি। সারা দেশের কাজ দেখানো হচ্ছে।',
  'place.opening': 'খোলা হচ্ছে…',

  // A work chosen on the map.
  'work.label': 'মানচিত্রে বেছে নেওয়া কাজ',
  'work.open': 'পুরো বিবরণ দেখুন',
  'work.back': '{place} ফিরে যান',
  'work.backCountry': 'সারা দেশে ফিরে যান',
  'work.notFound': 'এই কাজটি পাওয়া যায়নি।',

  // Near me.
  'nearMe.locating': 'আপনার অবস্থান খোঁজা হচ্ছে…',
  'nearMe.denied': 'অবস্থান পাওয়া যায়নি। তালিকা থেকে এলাকা বেছে নিন, বা নাম লিখে খুঁজুন।',
  'nearMe.outside': 'আপনি বাংলাদেশের বাইরে আছেন বলে মনে হচ্ছে। তালিকা থেকে এলাকা বেছে নিন, বা নাম লিখে খুঁজুন।',
  'nearMe.unsupported': 'এই ফোনে অবস্থান জানার সুবিধা নেই। তালিকা থেকে এলাকা বেছে নিন, বা নাম লিখে খুঁজুন।',
  'offline.notSaved': 'ইন্টারনেট নেই, আর এই জায়গার কাজের তালিকা এই ডিভাইসে এখনো সংরক্ষিত হয়নি।',
  'nearMe.failed': 'এলাকার তালিকা আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  'nearMe.private': 'আপনার অবস্থান এই ফোনেই থাকে।',
  'nearMe.approximate': 'আপনার অবস্থান কোনো এলাকার সীমানার ঠিক ভেতরে পড়েনি, তাই সবচেয়ে কাছের এলাকা দেখানো হচ্ছে।',
  'nearMe.union': 'আপনি সম্ভবত {place} আছেন।',
  'nearMe.unionShow': 'শুধু সেখানকার কাজ',
  'nearMe.wrong': 'ঠিক এলাকা নয়?',

  // The place picker (when location is refused, or chosen by hand).
  'picker.title': 'এলাকা বেছে নিন',
  'picker.step.division': 'বিভাগ',
  'picker.step.district': '{place} জেলাগুলো',
  'picker.step.upazila': '{place} উপজেলাগুলো',
  'picker.whole': 'পুরো {place}',
  'picker.back': 'পেছনে যান',
  'picker.close': 'বন্ধ করুন',
  'picker.search': 'নাম লিখে খুঁজুন',
  'picker.loading': 'এলাকার তালিকা আসছে…',
  'picker.error': 'এলাকার তালিকা আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  'picker.retry': 'আবার চেষ্টা করুন',

  // Layers and filters.
  'filters.title': 'মানচিত্রে কী দেখবেন',
  'filters.note': 'বাছাই মানচিত্র আর তালিকা দুটোতেই খাটে। মানচিত্রের সংখ্যা আর তালিকা একই কাজ গোনে।',
  'filters.metric': 'এলাকার রং যা বোঝায়',
  'metric.works': 'কাজের সংখ্যা',
  'metric.taka': 'টাকার অঙ্ক',
  'metric.per_person': 'জনপ্রতি টাকা',
  'metric.per_person.note': 'জনসংখ্যা (২০২২) জানা আছে শুধু বিভাগ, জেলা আর বেশির ভাগ উপজেলার।',
  'filters.stage': 'কাজের ধাপ',
  'filters.stage.default': 'কিছু বেছে না নিলে মানচিত্র গোনে এখনকার কাজ: খোলা টেন্ডার, চলমান কাজ আর সময় পেরোনো কাজ।',
  'filters.type': 'কাজের ধরন',
  'filters.type.default': 'কিছু বেছে না নিলে সব ধরনের কাজ।',
  'filters.fy': 'অর্থবছর',
  'filters.fy.from': 'প্রথম অর্থবছর',
  'filters.fy.to': 'শেষ অর্থবছর',
  'filters.fy.all': 'সব বছর',
  'filters.fy.range': '{from} থেকে {to}',
  'filters.value': 'কাজের টাকার অঙ্ক',
  'filters.value.min': 'সবচেয়ে কম',
  'filters.value.max': 'সবচেয়ে বেশি',
  'filters.value.any': 'যেকোনো অঙ্ক',
  'filters.value.noMin': 'নিচে সীমা নেই',
  'filters.value.noMax': 'ওপরে সীমা নেই',
  'filters.value.range': '{from} থেকে {to}',
  'filters.value.atLeast': '{from} বা তার বেশি',
  'filters.value.atMost': '{to} বা তার কম',
  'filters.clear': 'সব বাছাই মুছুন',
  'filters.done': 'মানচিত্রে দেখুন',
  'filters.close': 'বন্ধ করুন',
  'filters.active': '{n}টি বাছাই চালু',
  'filters.applying': 'মানচিত্র আর তালিকা বদলানো হচ্ছে…',

  // The legend.
  'legend.works': 'এখনকার কাজ',
  'legend.worksChosen': 'বেছে নেওয়া কাজ',
  'legend.taka': 'এখনকার কাজের টাকা',
  'legend.takaChosen': 'বেছে নেওয়া কাজের টাকা',
  'legend.per_person': 'জনপ্রতি টাকা',
  'legend.by.division': 'বিভাগ অনুযায়ী',
  'legend.by.district': 'জেলা অনুযায়ী',
  'legend.by.upazila': 'উপজেলা অনুযায়ী',
  'legend.by.union': 'ইউনিয়ন অনুযায়ী',
  'legend.lines': 'রাস্তার কাজ',
  'legend.linesNamed': 'শিরোনামে নাম থাকা রাস্তা',
  'legend.pins': 'ঠিক জায়গার কাজ',
  'legend.about': 'প্রায় এখানে — প্রতিষ্ঠানের জায়গা, ঠিক নয়',
  'legend.marksColour': 'রং = অবস্থা',
  'legend.noData': 'তথ্য নেই',
  'legend.noPopulation': 'জনসংখ্যা জানা নেই',
  'legend.empty': 'এখানে গোনার মতো কাজ নেই',
  'legend.open': 'রং কী বোঝায়, বদলান',

  'about.aria': '{headline}: প্রায় এখানে, ঠিক নয়',

  'label': 'বাংলাদেশের মানচিত্র',
  'loading': 'মানচিত্র আসছে…',
  'error': 'মানচিত্র দেখানো যাচ্ছে না। নিচের তালিকা থেকে সব তথ্য পড়া যাবে।',
  'attribution.osm': '© OpenStreetMap',
  'attribution.protomaps': 'Protomaps',
  'attribution.boundaries': 'অন্য উৎস',
  'attribution.boundariesTitle': 'এলাকার সীমানা: OCHA (COD-AB, CC BY-IGO) ও geoBoundaries (CC BY 3.0 IGO); সড়কের রেখা: এলজিইডি',
  'zoomIn': 'বড় করুন',
  'zoomOut': 'ছোট করুন',

  // The count chip on a place (docs/DESIGN.md "The map"): "৪২টি কাজ".
  'chip.works': '{n}টি কাজ',
  'chip.worksMany': '{n} কাজ',
  'chip.perPerson': 'জনপ্রতি {taka}',

  // Kept unchanged for the styleguide's toast demo (src/app/styleguide/Demos.tsx and its test); the
  // map itself no longer says either.
  'nearMe.found': 'মানচিত্র আপনার কাছাকাছি আনা হয়েছে। আপনার অবস্থান এই ফোনেই থাকে।',
  'layers.soon': 'স্তর ও বাছাইয়ের সুবিধা শিগগিরই চালু হবে।',
} as const satisfies Record<string, string>;
