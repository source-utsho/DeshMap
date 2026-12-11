// Round 2, the swipe shell and stories (src/components/story, src/components/shell/Panes.tsx,
// docs/DESIGN.md "The three panes" and "Stories"). Owner: shell/story (X3, 3257).
// Not in CLIENT_NAMESPACES: the panes' code brings these words with it (Panes.tsx imports both
// languages; the story pages send them with <ClientMessages>), the map route's budget is spent.

export const story = {
  'title': 'কাজের গল্প',

  // The rail: three buttons at the foot of the sheet's peek (and of each pane).
  'rail.label': 'দেখার ধরন',
  'rail.stories': 'গল্প',
  'rail.map': 'মানচিত্র',
  'rail.camera': 'ক্যামেরা',

  // The stories pane: the feed of the place on the map, as tall cards.
  'pane.heading.place': '{place} সরকারি কাজ',
  'pane.heading.country': 'সারা দেশের সরকারি কাজ',
  'pane.intro': 'একটি কাজে চাপুন: কী, কোথায়, কত টাকা, কে করছে, ধাপে ধাপে।',
  'pane.loading': 'কাজগুলো আসছে…',
  'pane.error': 'কাজগুলো আনা যায়নি।',
  'pane.retry': 'আবার চেষ্টা করুন',
  'pane.empty': 'এখানে দেখানোর মতো কোনো কাজ পাওয়া যায়নি।',
  'pane.more': 'আরও কাজ',
  'pane.back': 'মানচিত্রে ফিরুন',

  // The camera pane until the camera view (X2) is built.
  'camera.coming.title': 'ক্যামেরায় দেখা শিগগিরই আসছে',
  'camera.coming.body': 'ফোনের ক্যামেরা ধরলেই কাছের সরকারি কাজগুলো পর্দায় ভেসে উঠবে। ততক্ষণ আজকের তালিকা দেখুন।',
  'camera.coming.list': 'আজকের তালিকা দেখুন',

  // A story: one work, in parts, tapped through.
  'label': 'কাজের গল্প: {headline}',
  'part.what': 'কী ও কোথায়',
  'part.money': 'টাকা',
  'part.timeline': 'কবে কী হলো',
  'part.who': 'কে করছে, কার কাজ',
  'part.photos': 'মানুষের তোলা ছবি',
  'part.where': 'জায়গাটা কীভাবে জানি',
  'progress': 'অংশ {n}/{total}',
  'progress.label': '{total}টি অংশের {n} নম্বর',

  'nav.prev': 'আগের',
  'nav.next': 'পরের',
  'nav.prevWork': 'আগের কাজ',
  'nav.nextWork': 'পরের কাজ',
  'nav.close': 'গল্প বন্ধ করুন',
  'nav.page': 'পুরো পাতা',
  'nav.last': 'এই কাজের শেষ অংশ।',

  // The official title in part 1, clamped to three lines.
  'title.more': 'পুরো শিরোনাম',
  'title.less': 'শিরোনাম ছোট করুন',

  'money.none': 'টাকার অঙ্ক প্রকাশিত হয়নি।',
  'money.both': 'চুক্তি হয়েছে প্রাক্কলনের চেয়ে {share} {direction}।',
  'money.less': 'কমে',
  'money.more': 'বেশিতে',
  'money.same': 'চুক্তি প্রায় প্রাক্কলনের সমান।',
  'money.explain.estimate': 'প্রাক্কলন: কাজ শুরুর আগে দপ্তরের হিসাবে আনুমানিক খরচ।',
  'money.explain.contract': 'চুক্তি: যে দামে ঠিকাদারকে কাজ দেওয়া হয়েছে।',
  'money.explain.allocation': 'বরাদ্দ: এই কাজের জন্য রাখা সরকারি টাকা।',

  'who.firm': 'যে প্রতিষ্ঠান কাজ করছে',
  'who.firm.none': 'ঠিকাদারের নাম এখনো প্রকাশিত হয়নি।',
  'who.office': 'যে দপ্তর কাজটি দিয়েছে',
  'who.office.none': 'দপ্তরের নাম প্রকাশিত হয়নি।',
  'who.office.works': 'রেকর্ডে এই দপ্তরের {n}টি কাজ আছে',
  'who.firm.works': 'রেকর্ডে এই প্রতিষ্ঠানের {n}টি চুক্তি আছে',

  'photos.note': 'মানুষ এই ছবিগুলো পাঠিয়েছেন, মডারেটর দেখে প্রকাশ করেছেন।',

  // "How we know where" for an area (P3-P5): how it was read, by the stored evidence (story-facts.ts
  // whereBasis). An office's place is said to be the office's, never the work's.
  'where.basis.text': '{placeOf} নাম রেকর্ডের নিজের লেখায় আছে; জায়গাটি সেখান থেকেই জানা।',
  'where.basis.officeText': 'রেকর্ডের লেখায় {placeOf} নাম আছে, আর কাজ দেওয়া দপ্তরটিও এই জেলার; এর চেয়ে কাছের কোনো জায়গা রেকর্ড থেকে পড়া যায়নি।',
  'where.basis.lot': 'টেন্ডারের লটের তথ্যে জায়গা হিসেবে {place} লেখা আছে।',
  'where.basis.road': 'রেকর্ডে এলজিইডির রাস্তার আইডি {code} আছে। আইডির প্রথম পাঁচ অঙ্ক {placeOf} কোড, তাই কাজটি সেখানে দেখানো; রাস্তার রেখা আঁকা হয়নি।',
  'where.basis.roadNoCode': 'রেকর্ডে এলজিইডির একটি রাস্তার আইডি আছে; আইডির প্রথম পাঁচ অঙ্ক {placeOf} কোড, তাই কাজটি সেখানে দেখানো। রাস্তার রেখা আঁকা হয়নি।',
  'where.basis.office': 'রেকর্ড থেকে কাজের জায়গা পড়া যায়নি। দেখানো জায়গাটি কাজ দেওয়া দপ্তরের ({place}), কাজের নিজের জায়গা নয়।',
  'where.basis.territory': 'রেকর্ড থেকে কাজের জায়গা পড়া যায়নি। কাজ দেওয়া দপ্তরের যেসব কাজের জায়গা জানা, তার প্রায় সবই {placeIn}, তাই এটিও সেখানে দেখানো; কাজটি অন্য কোথাও হতে পারে।',
  'where.basis.portal': 'কাজটি একটি স্থানীয় পরিষদের নিজের ওয়েবসাইটে প্রকাশিত; জায়গাটি ({place}) সেই ওয়েবসাইট থেকে জানা।',

} as const satisfies Record<string, string>;
