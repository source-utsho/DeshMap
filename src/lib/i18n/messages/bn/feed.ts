// The feed of a place (docs/SPEC.md §2) and every list of works: sections, paging, empty states.
// Section keys are the FeedSectionKey values of src/lib/data/works.ts.

export const feed = {
  'heading': 'এখানকার কাজ',

  'section.tender_open': 'এখন টেন্ডার খোলা',
  'section.under_way': 'কাজ চলছে',
  'section.overdue': 'সময় পেরিয়েছে',
  'section.planned_this_year': 'এ বছরের পরিকল্পনায়',
  // Every finished work, newest first: its count is all of them since 2012, not "recently" (review round 2).
  'section.finished_recently': 'শেষ হওয়া কাজ, নতুনগুলো আগে',
  'section.planned': 'পরিকল্পনায়',
  'section.tender_closed': 'টেন্ডার বন্ধ, কাজ দেওয়া বাকি',
  'section.completion_unpublished': 'শেষের খবর প্রকাশিত নয়',
  'section.completed': 'কাজ শেষ',
  'section.cancelled': 'বাতিল',
  'section.unplaced': 'স্থান জানা নেই',
  'section.coarser': 'এ ছাড়া {place} কোথাও',
  'section.works': 'সব কাজ',

  'note.tender_open': 'যে টেন্ডার আগে বন্ধ হবে, সেটি আগে।',
  'note.planned_this_year': '{year} অর্থবছরে টেন্ডার আসার কথা।',
  'note.completion_unpublished':
    'শেষ হওয়ার তারিখ পেরিয়েছে, কিন্তু কাজটি শেষ হয়েছে কি না তা কোনো সরকারি পাতায় এখনো লেখা নেই।',
  'note.coarser': 'এগুলোর জায়গা শুধু {place} পর্যন্ত জানা। এখানেও হতে পারে, অন্য কোথাও-ও হতে পারে।',
  'note.unplaced': 'এই জেলার অফিস এগুলো কিনছে, কিন্তু কাজটি কোথায় তা রেকর্ড থেকে দেশম্যাপ বুঝতে পারেনি। এই জেলার বাইরেও হতে পারে।',

  'more': 'আরও দেখুন',
  'loading': 'আরও কাজ আসছে…',
  // (also for a busy or failing server: it does not blame the reader's connection; review round 5)
  'error': 'তালিকাটি এখন আনা যায়নি। একটু পরে আবার চেষ্টা করুন।',
  'end': 'এখানে আর কোনো কাজ নেই',
  // A list stops after 10 pages (the whole country's after 5) so nobody can copy all of it (card ND1).
  'ended': 'তালিকা এখানেই শেষ। আরও কাজ দেখতে ছোট কোনো জায়গা বা একটি ফিল্টার বেছে নিন।',

  'empty.noOpenTenders': 'এখানে এখন কোনো খোলা টেন্ডার নেই।',
  'empty.seeParentTenders': '{place} খোলা টেন্ডার দেখুন',
  'empty.seeParent': '{place} কাজ দেখুন',
  'empty.nothing': 'এখানে দেখানোর মতো কোনো কাজ পাওয়া যায়নি।',
  'empty.filtered': 'বেছে নেওয়া শর্তে কোনো কাজ মেলেনি।',
} as const satisfies Record<string, string>;
