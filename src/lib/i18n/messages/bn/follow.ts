// Follow and alerts, /following (docs/SPEC.md §9). Owner: the follow/offline session.

export const follow = {
  'button.follow': 'অনুসরণ করুন',
  'button.following': 'অনুসরণ করছেন',
  'soon': 'অনুসরণের সুবিধা শিগগিরই চালু হবে।',
  'page.title': 'যা অনুসরণ করছেন',
  'page.empty': 'আপনি এখনো কিছু অনুসরণ করছেন না। কোনো এলাকা, কাজ বা প্রতিষ্ঠানের পাতায় “অনুসরণ করুন” চাপুন।',
} as const satisfies Record<string, string>;
