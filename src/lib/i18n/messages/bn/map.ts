// The map route: the shell, near-me, the layers button, the first look before a place is chosen.

export const map = {
  'action.nearMe': 'আমার কাছে',
  'action.layers': 'স্তর ও বাছাই',

  'home.peek.title': 'আপনার এলাকার কাজ দেখুন',
  'home.peek.summary': '“আমার কাছে” চাপুন, বা এলাকার নাম লিখে খুঁজুন',
  'home.intro.heading': 'মানচিত্রে যা দেখবেন',
  'home.intro.body': 'প্রতিটি সরকারি কাজ একটি ধাপে থাকে। রং আর চিহ্ন দেখে ধাপ চেনা যায়।',
  'home.precision.heading': 'কাজটি ঠিক কোথায়, তা কতটা জানা',
  'home.precision.body':
    'সঠিক জায়গা জানা থাকলে তবেই পিন বসে। না জানা থাকলে আমরা এলাকাটি দেখাই আর পরিষ্কার বলে দিই।',
  'home.data.pending': 'কাজের তথ্য এখনো এই মানচিত্রে যোগ হয়নি। শিগগিরই আসছে।',
  'home.settings.heading': 'ভাষা ও চেহারা',

  'nearMe.locating': 'আপনার অবস্থান খোঁজা হচ্ছে…',
  'nearMe.denied': 'অবস্থান পাওয়া যায়নি। এলাকার নাম লিখে খুঁজতে পারেন।',
  'nearMe.outside': 'আপনি বাংলাদেশের বাইরে আছেন বলে মনে হচ্ছে। এলাকার নাম লিখে খুঁজুন।',
  'nearMe.unsupported': 'এই ফোনে অবস্থান জানার সুবিধা নেই। এলাকার নাম লিখে খুঁজুন।',
  'nearMe.found': 'মানচিত্র আপনার কাছাকাছি আনা হয়েছে। আপনার অবস্থান এই ফোনেই থাকে।',

  'label': 'বাংলাদেশের মানচিত্র',
  'loading': 'মানচিত্র আসছে…',
  'error': 'মানচিত্র দেখানো যাচ্ছে না। নিচের তালিকা থেকে সব তথ্য পড়া যাবে।',
  'attribution.osm': '© OpenStreetMap',
  'attribution.protomaps': 'Protomaps',
  'zoomIn': 'বড় করুন',
  'zoomOut': 'ছোট করুন',

  'layers.soon': 'স্তর ও বাছাইয়ের সুবিধা শিগগিরই চালু হবে।',
} as const satisfies Record<string, string>;
