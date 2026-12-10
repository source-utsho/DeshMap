// Round 2, the live map (src/components/live, docs/DESIGN.md "Live map"). Owner: live (X1).
// Sent to the map route by its server page (<ClientMessages namespaces={['live']}>), not with every page.

export const live = {
  'title': 'লাইভ মানচিত্র',

  // The round button's three states (its "off" label is map.action.nearMe).
  'button.following': 'আপনাকে অনুসরণ করছে',
  'button.heading': 'আপনার দিকে ঘুরছে',
  'button.free': 'আমার কাছে ফিরুন',
  'backToMe': 'আমার কাছে ফিরুন',

  // The boundary notice: "আপনি এখন রায়েদ ইউনিয়নে — এখানে ১২টি কাজ".
  'notice.in': 'আপনি এখন {place}',
  'notice.probably': 'আপনি সম্ভবত {place}',
  'notice.works': 'এখানে {works}',
  'notice.none': 'এখানে এখন কোনো কাজ নেই',
  'notice.see': 'দেখুন',
  'notice.close': 'বন্ধ করুন',

  'rough': 'আপনার অবস্থান মোটামুটি (± {distance})',
  'distance.m': '{n} মিটার',
  'distance.km': '{n} কিলোমিটার',
  'distance.near': 'খুব কাছে',

  'findIt': 'খুঁজে দিন · {n}',
  'findIt.label': 'আপনার এলাকায় {n}টি কাজের সঠিক জায়গা জানা নেই। খুঁজে দিতে সাহায্য করুন।',

  'calibrate.title': 'কম্পাস ঠিকমতো দিক পাচ্ছে না',
  'calibrate.body': 'ফোনটি বাতাসে ৮ আঁকার মতো ঘোরান',
  'calibrate.close': 'বুঝেছি',

  'denied.later': 'পরে চালু করতে ব্রাউজারের ঠিকানার পাশের চিহ্নে চাপুন, তারপর “অবস্থান” চালু করুন।',
  // No fix came in time (indoors, no signal): not a refusal.
  'unavailable.later': 'খোলা জায়গায় বা জানালার পাশে গিয়ে আবার চেষ্টা করুন।',

  // The near-me card once the live map is sure of the union (the boundary notice's "now").
  'card.in': 'আপনি এখন {place} আছেন।',

  'settings.title': 'লাইভ মানচিত্র',
  'settings.buzz': 'নতুন ইউনিয়নে ঢুকলে ফোন একবার হালকা কাঁপবে',
} as const satisfies Record<string, string>;
