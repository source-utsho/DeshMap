// Offline notice, the page the service worker shows for a page never saved, and read-aloud
// (docs/SPEC.md §11). Owner: the follow/offline session.

export const offline = {
  'banner': 'ইন্টারনেট নেই — সংরক্ষিত তথ্য দেখানো হচ্ছে',
  'bannerSaved': 'ইন্টারনেট নেই — {when} সংরক্ষিত তথ্য দেখানো হচ্ছে',
  'bannerNoCopy': 'ইন্টারনেট নেই',
  'page.title': 'এই পাতাটি এখনো সংরক্ষিত হয়নি',
  'page.body':
    'ইন্টারনেট নেই। আগে খোলা পাতাগুলো ইন্টারনেট ছাড়াও দেখা যায়, কিন্তু এই পাতাটি এই ডিভাইসে এখনো খোলা হয়নি।',
  'page.home': 'মানচিত্রে ফিরে যান',
  'page.saved': 'এই ডিভাইসে যা সংরক্ষিত আছে',
  'readAloud.play': 'পড়ে শোনান',
  'readAloud.stop': 'থামান',
} as const satisfies Record<string, string>;
