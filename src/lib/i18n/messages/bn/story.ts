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
  'camera.coming.body': 'শিগগিরই ফোনের ক্যামেরা ধরলেই কাছের সরকারি কাজগুলো পর্দায় ভেসে উঠবে। ততক্ষণ আজকের তালিকা দেখুন।',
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

} as const satisfies Record<string, string>;
