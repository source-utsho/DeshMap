// The join sheet: one sheet for joining and signing in, by mobile number, email or a passkey
// (docs/specs/network-2-sign-up/SPEC.md B1–B6, B13, B33; card C6). Words marked "SPEC §5" are part of
// a rule and are copied from the spec exactly. Not in CLIENT_NAMESPACES: the lazy JoinSheet brings
// these words with its own code, both languages (B27). The entry lines (entry.*) are read on the
// server by /following and /me and handed to the button as text.
//
// One rule runs through every line: nothing says whether an address already has an account until
// its code is right (B10).

export const join = {
  // Entry points (server pages hand these to JoinButton).
  'entry.button': 'যোগ দিন',
  'entry.lead': 'যোগ দিলে আপনার এলাকা আর যা অনুসরণ করেন, সব যেকোনো ফোনে আপনার সাথে থাকবে। কোনো পাসওয়ার্ড লাগবে না।',
  'entry.following': 'যোগ দিলে যা অনুসরণ করেন, তা যেকোনো ফোনে পাবেন।', // true with nothing followed yet too (C18 N11)

  // The sheet.
  title: 'DeshMap-এ যোগ দিন', // SPEC §5
  under: 'মোবাইল নম্বর, ইমেইল বা Facebook। যেকোনো একটি দিয়েই হবে।', // SPEC §5
  promise:
    'আপনার নম্বর, ইমেইল বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।', // SPEC §5 (C17 item 5)
  // The same without Facebook, when no Facebook app is set up (card C10b).
  'under.no.facebook': 'মোবাইল নম্বর বা ইমেইল। যেকোনো একটি দিয়েই হবে।',
  'promise.no.facebook':
    'আপনার নম্বর বা ইমেইল কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  // The same for every other set of ways a server may have set up (card C15 item 14).
  'under.mobile.facebook': 'মোবাইল নম্বর বা Facebook। যেকোনো একটি দিয়েই হবে।',
  'under.email.facebook': 'ইমেইল বা Facebook। যেকোনো একটি দিয়েই হবে।',
  'under.mobile': 'মোবাইল নম্বর দিয়েই হবে।',
  'under.email': 'ইমেইল দিয়েই হবে।',
  'under.facebook': 'Facebook দিয়েই হবে।',
  'promise.mobile.facebook':
    'আপনার নম্বর বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  'promise.email.facebook':
    'আপনার ইমেইল বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  'promise.mobile':
    'আপনার নম্বর কাউকে দেখানো হয় না। DeshMap এটি তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  'promise.email':
    'আপনার ইমেইল কাউকে দেখানো হয় না। DeshMap এটি তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  'promise.facebook': 'আপনার Facebook কাউকে দেখানো হয় না। DeshMap এটি তালাবদ্ধ করে রাখে, শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।',
  // A returning member: the same sheet is the way back in (C17 item 12). Only the ways set up.
  returning: 'আগে যোগ দিয়ে থাকলে একই নম্বর, ইমেইল বা Facebook দিয়ে ঢুকুন।',
  'returning.no.facebook': 'আগে যোগ দিয়ে থাকলে একই নম্বর বা ইমেইল দিয়ে ঢুকুন।',
  'returning.mobile.facebook': 'আগে যোগ দিয়ে থাকলে একই নম্বর বা Facebook দিয়ে ঢুকুন।',
  'returning.email.facebook': 'আগে যোগ দিয়ে থাকলে একই ইমেইল বা Facebook দিয়ে ঢুকুন।',
  'returning.mobile': 'আগে যোগ দিয়ে থাকলে একই নম্বর দিয়ে ঢুকুন।',
  'returning.email': 'আগে যোগ দিয়ে থাকলে একই ইমেইল দিয়ে ঢুকুন।',
  'returning.facebook': 'আগে যোগ দিয়ে থাকলে একই Facebook দিয়ে ঢুকুন।',
  close: 'বন্ধ করুন',
  back: 'পেছনে',
  loading: 'খুলছে…',

  // The ways step (B1).
  'way.mobile': 'মোবাইল নম্বর দিয়ে',
  'way.email': 'ইমেইল দিয়ে',
  'way.stopped': 'আজ বন্ধ',
  'way.stopped.line': '{way} আজকের মতো বন্ধ। অন্য উপায়ে চেষ্টা করুন।',
  'way.stopped.all': 'আজ কোনো উপায়েই কোড পাঠানো যাচ্ছে না। কাল আবার চেষ্টা করুন।',
  'way.name.mobile': 'মোবাইল নম্বর',
  'way.name.email': 'ইমেইল',
  'way.none': 'এই মুহূর্তে কোড দিয়ে যোগ দেওয়া যাচ্ছে না। পাসকি থাকলে তা দিয়ে ঢুকুন।',
  'way.facebook': 'Facebook দিয়ে চালিয়ে যান',
  'facebook.no': 'Facebook-এ আপনি অনুমতি দেননি, তাই ঢোকা হয়নি। আবার চেষ্টা করুন, বা অন্য উপায়ে ঢুকুন।',
  'facebook.retry': 'Facebook দিয়ে ঢোকা হয়নি। আবার চেষ্টা করুন।',
  'facebook.refused': 'এই Facebook অ্যাকাউন্ট দিয়ে DeshMap-এ ঢোকা যাবে না।',
  'facebook.taken': 'এই Facebook দিয়ে আগে থেকেই আরেকটি অ্যাকাউন্ট আছে। সেই অ্যাকাউন্টে ঢুকুন।', // C15 item 25
  'facebook.too.many': 'এই অ্যাকাউন্টে আর নতুন ঢোকার উপায় যোগ করা যাবে না। আগে একটি সরিয়ে দিন।', // C15 item 25
  'facebook.limited': 'এখান থেকে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  'facebook.off': 'Facebook দিয়ে ঢোকা এখন খোলা নেই। অন্য উপায়ে ঢুকুন।',
  or: 'অথবা',
  passkey: 'পাসকি দিয়ে ঢুকুন',
  'passkey.hint': 'আগে পাসকি বানিয়ে থাকলে', // C17 m18
  'passkey.unknown': 'এই পাসকি DeshMap চেনে না। নম্বর বা ইমেইল দিয়ে ঢুকুন।',
  // The prompt ended (no passkey here, or closed): neutral, the code ways set up only (C15 item 43).
  'passkey.not.finished': 'পাসকি দিয়ে ঢোকা হয়নি। মোবাইল নম্বর বা ইমেইল দিয়েও ঢুকতে পারেন।',
  'passkey.not.finished.mobile': 'পাসকি দিয়ে ঢোকা হয়নি। মোবাইল নম্বর দিয়েও ঢুকতে পারেন।',
  'passkey.not.finished.email': 'পাসকি দিয়ে ঢোকা হয়নি। ইমেইল দিয়েও ঢুকতে পারেন।',
  'passkey.not.finished.none': 'পাসকি দিয়ে ঢোকা হয়নি।',

  // The address step (B3, B4).
  'mobile.title': 'আপনার মোবাইল নম্বর',
  'mobile.label': 'মোবাইল নম্বর',
  'mobile.hint': '০১ দিয়ে শুরু, ১১ সংখ্যা',
  'mobile.invalid': 'এটি বাংলাদেশের মোবাইল নম্বর মনে হচ্ছে না। ০১ দিয়ে শুরু করে ১১ সংখ্যা লিখুন।',
  'email.title': 'আপনার ইমেইল',
  'email.label': 'ইমেইল ঠিকানা',
  'email.hint': 'যেমন name@example.com',
  'email.invalid': 'ইমেইল ঠিকানাটি ঠিক মনে হচ্ছে না। আবার দেখে লিখুন।',
  'send.button': 'কোড পাঠান',
  'send.limited': 'এই ঠিকানায় অনেকবার কোড পাঠানো হয়েছে। {time} পরে আবার চেষ্টা করুন।',
  'send.failed': 'কোড পাঠানো যায়নি। আবার চেষ্টা করুন, বা অন্য উপায়ে।',
  'send.stopped': '{way} আজকের মতো বন্ধ।',
  'send.try.other': '{way} দিয়ে চেষ্টা করুন',

  // The code step (B3, B4, B33).
  'code.title': 'কোডটি লিখুন',
  'code.sent': '{where}-এ ৬ সংখ্যার কোড পাঠানো হয়েছে। ১০ মিনিটের মধ্যে লিখুন।', // SPEC §5
  'code.label': '৬ সংখ্যার কোড',
  'code.button': 'নিশ্চিত করুন', // the same for joining and signing in (B10; C17 item 4)
  'code.preview': 'প্রিভিউ: কোনো বার্তা পাঠানো হয়নি। আপনার কোড {code}', // SPEC §5
  'code.resend': 'নতুন কোড পাঠান',
  'code.resend.wait': '{n} সেকেন্ড পরে নতুন কোড চাইতে পারবেন',
  'code.resent': 'নতুন কোড পাঠানো হয়েছে।',
  'code.change.mobile': 'নম্বর বদলান',
  'code.change.email': 'ইমেইল বদলান',
  'code.spam': 'মেইল না এলে স্প্যাম ফোল্ডারও দেখুন।',
  'code.wrong': 'কোডটি মেলেনি। আরও {n} বার চেষ্টা করতে পারবেন।',
  'code.wrong.last': 'কোডটি মেলেনি। এই কোডে আর চেষ্টা করা যাবে না। নতুন কোড চান।',
  'code.gone': 'এই কোডের সময় শেষ। নতুন কোড চান।',
  'code.wait': '{n} সেকেন্ড পরে নতুন কোড চাইতে পারবেন।',
  'code.invalid': '৬ সংখ্যার কোডটি লিখুন।',

  // The name step (B6, B13, B14).
  'name.title': 'আপনার নাম',
  'name.label': 'যে নামে দেখা যাবে',
  'name.helper': 'আপনার পোস্টের পাশে এই নাম থাকবে। পরে বদলানো যায়।', // SPEC §5
  'name.button': 'এগিয়ে যান', // the area step follows (C17 item 3)
  'name.empty': 'একটি নাম লিখুন।',
  'name.short': 'নামে অন্তত ২টি অক্ষর লিখুন।',
  'name.long': 'নাম ৪০ অক্ষরের মধ্যে রাখুন।',
  'name.reserved': 'এই নাম DeshMap নিজের জন্য রেখেছে। অন্য একটি নাম লিখুন।',
  'name.no.proof': 'সময় শেষ হয়ে গেছে। আবার প্রথম থেকে শুরু করুন।',

  // The area step (B6, B15; card C7): after the name, skippable.
  'area.title': 'আপনার এলাকা',
  'area.helper': 'DeshMap খুললে এই এলাকার মানচিত্র ও ফিড আগে আসবে।', // SPEC §5
  'area.follows': 'বেছে নিলে এলাকাটি আপনার অনুসরণের তালিকাতেও যোগ হবে।', // C11c
  'area.offered': 'মানচিত্রে আপনি যে এলাকা দেখছিলেন',
  'area.offered.choose': '{place} বেছে নিন', // the offered place as a button with a verb (C18 item 3)
  'area.search.label': 'অথবা অন্য এলাকা খুঁজুন',
  'area.search.first': 'আপনার এলাকা খুঁজুন',
  'area.search.hint': 'জেলা, উপজেলা, ইউনিয়ন, সিটি বা পৌরসভার নাম লিখুন',
  'area.results': 'যে এলাকাগুলো মিলেছে',
  'area.searching': 'খুঁজছে…',
  'area.none': 'এই নামে কোনো জেলা, উপজেলা, ইউনিয়ন, সিটি বা পৌরসভা পাওয়া যায়নি। বানানটি আবার দেখুন।',
  'area.search.failed': 'খোঁজা গেল না।',
  'area.search.again': 'আবার খুঁজুন',
  'area.skip': 'এখন নয়',
  'area.continue': 'এগিয়ে যান', // "Keep my area where I am" on, the place known (C18 item 2)
  'area.later': 'পরে “আমার পাতা” থেকেও বেছে নিতে পারবেন।',
  'area.not.place': 'এই জায়গাটি এলাকা হিসেবে বেছে নেওয়া যায় না। একটি জেলা, উপজেলা বা ইউনিয়ন বেছে নিন।',
  'area.blocked': 'এই অ্যাকাউন্টে এখন এলাকা বেছে নেওয়া যাচ্ছে না।',
  'area.signed.out': 'আপনি বেরিয়ে গেছেন। আবার ঢুকে এলাকা বেছে নিন।', // C15 item 19

  // The passkey offer (B8; card C7): once, after a new account is made.
  'offer.title': 'পাসকি যোগ করবেন?',
  'offer.lead': 'পরের বার ঢোকার সবচেয়ে দ্রুত উপায়: ফোনের আঙুলের ছাপ, মুখ বা স্ক্রিন লক। কোনো কোড লাগবে না।',
  'offer.add': 'পাসকি যোগ করুন',
  'offer.skip': 'এখন নয়',
  'offer.later': 'পরে “আমার পাতা” থেকেও যোগ করতে পারবেন।',
  'offer.cancelled': 'পাসকি যোগ হয়নি। আবার চেষ্টা করুন, অথবা “এখন নয়” বেছে নিন।',
  'offer.area': 'আপনার এলাকা {place}। আপনি এখন এটি অনুসরণ করছেন, “যা অনুসরণ করছেন” পাতায় দেখবেন।',
  'offer.area.full': 'আপনার এলাকা {place}। অনুসরণের তালিকা পূর্ণ, তাই এটি অনুসরণ করা হয়নি।', // C15 item 19
  // Where the member is now ("Keep my area where I am"), in the switch's own words (contrib position.here.*): the area step's card and the passkey offer; not a chosen area (C18 item 2).
  'here.place': 'এখন এখানে: {place}। আপনি এখানে থাকা পর্যন্ত এটি অনুসরণ করা হচ্ছে।',
  'here.place.full': 'এখন এখানে: {place}। আপনার অনুসরণের তালিকা ভরা, তাই এটি অনুসরণ করা হয়নি।',
  'here.now': 'এখন এখানে: {place}।',

  // Done.
  'done.joined': 'DeshMap-এ স্বাগতম, {name}।',
  'done.signed.in': 'আপনি ঢুকেছেন।',

  // Deleting the account on /me (B19, B20; card C12 part b). Read by the lazy DeleteAccountPanel,
  // except the section's heading, lead and button, which /me reads on the server.
  'delete.heading': 'অ্যাকাউন্ট মুছে ফেলা',
  'delete.lead': 'যেকোনো সময় অ্যাকাউন্টটি মুছে ফেলতে পারেন। আগে দেখানো হবে কী মুছে যাবে আর কী থাকবে।',
  'delete.button': 'অ্যাকাউন্ট মুছুন',
  'delete.title': 'অ্যাকাউন্টটি মুছে ফেলবেন?',
  'delete.what':
    'অ্যাকাউন্ট, ঢোকার উপায় (জমা রাখা নম্বর, ইমেইল ও Facebook সহ), অনুসরণ ও এলাকা এখনই মুছে যাবে। অপেক্ষায় থাকা পাঠানো তথ্য তুলে নেওয়া হবে। অনুমোদিত ছবি ও রিপোর্ট থাকবে, তবে আপনার সাথে কোনো যোগ থাকবে না।', // SPEC §5
  'delete.also': 'জমা রাখা অবস্থান ও পাসকিও মুছে যাবে, সব ফোন ও কম্পিউটার থেকে আপনি বেরিয়ে যাবেন, আর এই ডিভাইসের অনুসরণ-তালিকা খালি হবে।',
  'delete.final': 'এটি ফেরানো যায় না। পরে আবার যোগ দিলে একটি নতুন অ্যাকাউন্ট হবে।',
  'delete.final.blocked': 'এটি ফেরানো যায় না, আর একই নম্বর, ইমেইল বা Facebook দিয়ে আবার যোগ দেওয়া যাবে না।',
  'delete.confirm': 'হ্যাঁ, এখনই মুছুন',
  'delete.keep': 'অ্যাকাউন্ট রাখুন',
  'delete.done': 'আপনার অ্যাকাউন্ট মুছে ফেলা হয়েছে। সব ফোন ও কম্পিউটার থেকে আপনি বেরিয়ে গেছেন।',
  'delete.done.maybe': 'যদি এখানে আপনার কোনো অ্যাকাউন্ট থেকে থাকে, সেটি মুছে ফেলা হয়েছে।',
  'delete.error.signed_out': 'আপনি বেরিয়ে গেছেন, তাই কিছু মোছা হয়নি। আবার ঢুকে চেষ্টা করুন।',
  'delete.error.signed_out.after': 'আপনি এখন বেরিয়ে গেছেন: আগের যে চেষ্টার পরিষ্কার উত্তর আসেনি, সম্ভবত তাতেই অ্যাকাউন্টটি মুছে গেছে।',
  'delete.error.forbidden': 'এই পাতা থেকে মোছা গেল না, কিছু মোছা হয়নি। পাতাটি আবার খুলে চেষ্টা করুন।',
  'delete.error.rate_limited': 'অনেকবার চেষ্টা হয়েছে, কিছু মোছা হয়নি। কয়েক মিনিট পরে আবার চেষ্টা করুন।',
  'delete.error.offline': 'ইন্টারনেট সংযোগ নেই, কিছু মোছা হয়নি। সংযোগ পেলে আবার চেষ্টা করুন।',
  'delete.error.network': 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে, তাই জানা যায়নি অ্যাকাউন্টটি মুছেছে কি না। আবার চেষ্টা করুন।',
  'delete.error.generic': 'কিছু একটা কাজ করেনি। আবার চেষ্টা করুন।',
  'delete.error.unknown': 'অ্যাকাউন্টটি মুছেছে কি না জানা যায়নি: আগের একটি চেষ্টার পরিষ্কার উত্তর আসেনি। সংযোগ থাকলে পাতাটি আবার লোড করে দেখুন: তখনও ঢুকে থাকলে মোছা হয়নি।',

  // Answers any step can get.
  refused: 'এই নম্বর বা ইমেইল দিয়ে DeshMap ব্যবহার করা যাবে না।',
  'rate.limited': 'অনেকবার চেষ্টা হয়েছে। {time} পরে আবার চেষ্টা করুন।',
  offline: 'ইন্টারনেট সংযোগ নেই। সংযোগ পেলে আবার চেষ্টা করুন।',
  network: 'সংযোগে সমস্যা হলো। আবার চেষ্টা করুন।',
  'try.again': 'কিছু একটা ঠিকমতো হয়নি। আবার চেষ্টা করুন।',
  'start.again': 'আবার প্রথম থেকে শুরু করুন',
} as const satisfies Record<string, string>;
