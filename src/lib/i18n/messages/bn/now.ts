// The feed pane: "Now" (what is new in the record near you, or in what you follow) beside "All works"
// (docs/specs/network-1-pages-feed/SPEC.md §5, A1–A12). Owner: network step 1. Not in
// CLIENT_NAMESPACES: the lazy FeedPane brings these words with its own code.
//
// Neutral words only (A6): an end date that has passed says what the record shows and nothing else.

export const now = {
  rail: 'ফিড',
  'tab.label': 'ফিডে কী দেখবেন',
  'tab.now': 'এখন',
  'tab.all': 'সব কাজ',

  'heading.place': '{place} নতুন যা হলো',
  'heading.country': 'সারা দেশে নতুন যা হলো',
  'heading.following': 'আপনি যা অনুসরণ করেন, তাতে নতুন যা হলো',
  intro: 'নথিতে গত ৩০ দিনে: নতুন টেন্ডার, সই হওয়া চুক্তি, পেরিয়ে যাওয়া শেষের তারিখ। নতুনগুলো আগে।',
  back: 'মানচিত্রে ফিরুন',

  'reach.label': 'কতটা এলাকা',
  'reach.union': 'ইউনিয়ন',
  'reach.upazila': 'উপজেলা',
  'reach.district': 'জেলা',
  'reach.country': 'সারা দেশ',

  'following.chip': 'অনুসরণ',
  'following.pages': 'অনুসরণ করার পাতা',
  'following.empty': 'আপনি এখনো কিছু অনুসরণ করেন না। কোনো এলাকা, কাজ, দপ্তর বা ঠিকাদারের পাতায় “অনুসরণ করুন” চাপুন, তার খবর এখানে আসবে।',
  'following.none': 'আপনি যা অনুসরণ করেন, তাতে গত ৩০ দিনে নথিতে নতুন কিছু নেই।',
  mark: 'আপনি অনুসরণ করেন',

  'kind.tender': 'নতুন টেন্ডার',
  'kind.signed': 'চুক্তি সই',
  'kind.due': 'শেষের তারিখ পার',
  'say.tender': '{date} তারিখে এই কাজের টেন্ডার প্রকাশ হয়েছে।',
  'say.signed': '{date} তারিখে এই কাজের চুক্তি সই হয়েছে।',
  'say.due': 'চুক্তিতে কাজ শেষ হওয়ার তারিখ ছিল {date}। নথিতে কাজ শেষ হওয়ার খবর নেই।',

  'fold.tender': '{date} তারিখে এই দপ্তর {n}টি কাজের টেন্ডার প্রকাশ করেছে।',
  'fold.signed': '{date} তারিখে এই দপ্তরের {n}টি কাজের চুক্তি সই হয়েছে।',
  'fold.due': 'চুক্তিতে এই দপ্তরের {n}টি কাজ শেষ হওয়ার তারিখ ছিল {date}। নথিতে এগুলো শেষ হওয়ার খবর নেই।',
  'fold.open': '{n}টি কাজ দেখুন',
  'fold.close': 'গুটিয়ে রাখুন',

  more: 'আরও দেখুন',
  older: 'আরও পুরোনো',
  'older.heading': 'আগের খবর, ১৮০ দিন পর্যন্ত',
  end: 'গত ১৮০ দিনে নথিতে এখানে এর বেশি কিছু নেই।',
  ended: 'এর চেয়ে পুরোনো কিছু এখানে দেখানো হয় না।',

  thin: 'এই এলাকায় গত ৩০ দিনে নথিতে নতুন কিছু কম।',
  'wider.upazila': 'পুরো উপজেলা দেখুন',
  'wider.district': 'পুরো জেলা দেখুন',
  'wider.country': 'সারা দেশ দেখুন',
  fallback: 'আশপাশের বড় এলাকা থেকে: {place}',

  loading: 'নতুন খবর আসছে…',
  error: 'ফিড আনা যায়নি।',
  retry: 'আবার চেষ্টা করুন',

  // People's posts among them (network step 3, card 13); the lines above stay as they are while posts are off.
  'posts.chip': 'মানুষের পোস্ট',
  // One line each on a phone: the chip under them stays where the finger is.
  'posts.intro': 'নথির খবর আর মানুষের পোস্ট, নতুনগুলো আগে।',
  'posts.only': 'মানুষের নিজের কথা, নথির কথা নয়।',
  'posts.none': 'গত ৩০ দিনে এখানে কোনো পোস্ট নেই।',
  'posts.none.following': 'আপনি যা অনুসরণ করেন, তা নিয়ে গত ৩০ দিনে কোনো পোস্ট নেই।',
  'posts.older': 'আগের পোস্ট, ১৮০ দিন পর্যন্ত',
  'posts.end': 'গত ১৮০ দিনে এখানে এই পোস্টগুলোই আছে।',
  'posts.end.none': 'গত ১৮০ দিনেও কোনো পোস্ট নেই।',
  'posts.ended': 'এর চেয়ে পুরোনো কিছু এখানে দেখানো হয় না। আরও পুরোনো পোস্ট থাকলে “মানুষের পোস্ট” চাপলে পাবেন।',
  'posts.ended.open': 'মানুষের পোস্ট দেখুন',
  // After a post from the feed, when this list does not hold it.
  'posts.where': 'আপনার পোস্টটি আছে “{page}” পাতায়।',
  'posts.where.see': 'আপনার পোস্টটি দেখুন',

  // Pages to follow (card C6): every reason is a number from the record, never a count of people.
  'suggest.all': 'সব দেখুন',
  'suggest.close': 'বন্ধ করুন',
  'suggest.kind.place': 'জায়গা',
  'suggest.kind.office': 'সরকারি ক্রয় দপ্তর',
  'suggest.kind.firm': 'ঠিকাদার',
  'suggest.kind.work': 'সরকারি কাজ',
  'suggest.group.place': 'জায়গা',
  'suggest.group.office': 'দপ্তর',
  'suggest.group.firm': 'ঠিকাদার',
  'suggest.group.work': 'চলমান কাজ',
  'suggest.why.place': 'নথিতে {n}টি কাজ',
  'suggest.why.office.upazila': 'এই উপজেলায় {n}টি কাজ কেনে',
  'suggest.why.office.city': 'এই সিটি কর্পোরেশনে {n}টি কাজ কেনে',
  'suggest.why.office.district': 'এই জেলায় {n}টি কাজ কেনে',
  'suggest.why.office.division': 'এই বিভাগে {n}টি কাজ কেনে',
  'suggest.why.office.country': 'সারা দেশে {n}টি কাজ কেনে',
  'suggest.why.firm.upazila': 'এই উপজেলায় {n}টি চুক্তি',
  'suggest.why.firm.city': 'এই সিটি কর্পোরেশনে {n}টি চুক্তি',
  'suggest.why.firm.district': 'এই জেলায় {n}টি চুক্তি',
  'suggest.why.firm.division': 'এই বিভাগে {n}টি চুক্তি',
  'suggest.why.firm.country': 'সারা দেশে {n}টি চুক্তি',
  'suggest.why.work.contract': 'চলমান · চুক্তি {taka}',
  'suggest.why.work.estimate': 'চলমান · আনুমানিক খরচ {taka}',
  'suggest.why.work.allocation': 'চলমান · বরাদ্দ {taka}',
  'suggest.why.work.value': 'চলমান · {taka}',

  // The join line at the top of the feed for a visitor (network step 2, card C6). The sheet's own
  // words come with the sheet (namespace join); these two ship with the feed.
  'join.lead': 'যোগ দিলে আপনার এলাকা আর যা অনুসরণ করেন, সব যেকোনো ফোনে আপনার সাথে থাকবে।',
  'join.button': 'যোগ দিন',
  'join.done': 'আপনি ঢুকেছেন।',
} as const satisfies Record<string, string>;
