// "What this means": machine-written explanations (docs/SPEC.md §13, docs/AI.md). Owner: the AI-text session.

export const ai = {
  'heading': 'এর মানে কী',
  'label': 'যন্ত্রে লেখা ব্যাখ্যা',
  'chip': 'যন্ত্রে লেখা',
  'line.what': 'কী কাজ, কোথায়',
  'line.pay': 'কে টাকা দিচ্ছে, কত',
  'line.when': 'কে করবে, কবে',
  'original.heading': 'সরকারি পাতায় যা লেখা',
  'original.inEnglish': 'ইংরেজিতে',
  'original.inBangla': 'বাংলায়',
  'how.summary': 'কীভাবে লেখা হলো',
  'how.body':
    'এই লেখাটি একটি কৃত্রিম বুদ্ধিমত্তা (এআই) মডেল সরকারি পাতায় প্রকাশিত তথ্য থেকে সহজ ভাষায় লিখেছে। এর প্রতিটি সংখ্যা, তারিখ আর নাম মূল তথ্যের সঙ্গে মিলিয়ে দেখা হয়েছে, তবু ভুল থাকতে পারে। নিশ্চিত হতে সরকারি রেকর্ড দেখুন।',
  'how.records': 'সরকারি রেকর্ড দেখুন',
  'how.written': '{date} তারিখে লেখা',
  'how.model': 'মডেল',
} as const satisfies Record<string, string>;
