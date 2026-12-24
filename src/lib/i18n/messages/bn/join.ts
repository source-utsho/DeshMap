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
  'entry.following': 'যোগ দিলে এই অনুসরণগুলো আপনার অ্যাকাউন্টে থাকবে, অন্য ফোনেও পাবেন।',

  // The sheet.
  title: 'DeshMap-এ যোগ দিন', // SPEC §5
  under: 'মোবাইল নম্বর, ইমেইল বা Facebook। যেকোনো একটি দিয়েই হবে।', // SPEC §5
  promise:
    'আপনার নম্বর, ইমেইল বা Facebook কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, আপনাকে আবার ঢুকতে দিতে এবং আপনার অ্যাকাউন্ট নিয়ে আপনার সাথে যোগাযোগ করতে।', // SPEC §5
  // The same without Facebook, when no Facebook app is set up (card C10b).
  'under.no.facebook': 'মোবাইল নম্বর বা ইমেইল। যেকোনো একটি দিয়েই হবে।',
  'promise.no.facebook':
    'আপনার নম্বর বা ইমেইল কাউকে দেখানো হয় না। DeshMap এগুলো তালাবদ্ধ করে রাখে, আপনাকে আবার ঢুকতে দিতে এবং আপনার অ্যাকাউন্ট নিয়ে আপনার সাথে যোগাযোগ করতে।',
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
  'facebook.taken': 'এটি দিয়ে আগে থেকেই একটি অ্যাকাউন্ট আছে। সেটি দিয়ে ঢুকুন।',
  'facebook.too.many': 'এই অ্যাকাউন্টে যতগুলো ঢোকার উপায় রাখা যায়, সবই আছে। আগে একটি সরিয়ে দিন।',
  'facebook.limited': 'এখান থেকে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  'facebook.off': 'Facebook দিয়ে ঢোকা এখন খোলা নেই। অন্য উপায়ে ঢুকুন।',
  or: 'অথবা',
  passkey: 'পাসকি দিয়ে ঢুকুন',
  'passkey.cancelled': 'পাসকি দিয়ে ঢোকা হয়নি। আবার চেষ্টা করুন।',
  'passkey.unknown': 'এই পাসকি DeshMap চেনে না। নম্বর বা ইমেইল দিয়ে ঢুকুন।',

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
  'send.limited': 'এই ঠিকানায় আজ অনেক কোড পাঠানো হয়েছে। {time} পরে আবার চেষ্টা করুন।',
  'send.failed': 'কোড পাঠানো যায়নি। আবার চেষ্টা করুন, বা অন্য উপায়ে।',
  'send.stopped': '{way} আজকের মতো বন্ধ।',
  'send.try.other': '{way} দিয়ে চেষ্টা করুন',

  // The code step (B3, B4, B33).
  'code.title': 'কোডটি লিখুন',
  'code.sent': '{where}-এ ৬ সংখ্যার কোড পাঠানো হয়েছে। ১০ মিনিটের মধ্যে লিখুন।', // SPEC §5
  'code.label': '৬ সংখ্যার কোড',
  'code.button': 'ঢুকুন',
  'code.preview': 'প্রিভিউ: কোনো বার্তা পাঠানো হয়নি। আপনার কোড {code}', // SPEC §5
  'code.resend': 'নতুন কোড পাঠান',
  'code.resend.wait': '{n} সেকেন্ড পরে নতুন কোড চাইতে পারবেন',
  'code.resent': 'নতুন কোড পাঠানো হয়েছে।',
  'code.change': 'নম্বর বা ইমেইল বদলান',
  'code.wrong': 'কোডটি মেলেনি। আরও {n} বার চেষ্টা করতে পারবেন।',
  'code.wrong.last': 'কোডটি মেলেনি। এই কোডে আর চেষ্টা করা যাবে না। নতুন কোড চান।',
  'code.gone': 'এই কোডের সময় শেষ। নতুন কোড চান।',
  'code.wait': '{n} সেকেন্ড পরে নতুন কোড চাইতে পারবেন।',
  'code.invalid': '৬ সংখ্যার কোডটি লিখুন।',

  // The name step (B6, B13, B14).
  'name.title': 'আপনার নাম',
  'name.label': 'যে নামে দেখা যাবে',
  'name.helper': 'আপনার পোস্টের পাশে এই নাম থাকবে। পরে বদলানো যায়।', // SPEC §5
  'name.button': 'শেষ করুন',
  'name.empty': 'একটি নাম লিখুন।',
  'name.short': 'নামে অন্তত ২টি অক্ষর লিখুন।',
  'name.long': 'নাম ৪০ অক্ষরের মধ্যে রাখুন।',
  'name.reserved': 'এই নাম DeshMap নিজের জন্য রেখেছে। অন্য একটি নাম লিখুন।',
  'name.no.proof': 'অনেকক্ষণ হয়ে গেছে। আবার প্রথম থেকে শুরু করুন।',

  // Done.
  'done.joined': 'DeshMap-এ স্বাগতম, {name}।',
  'done.signed.in': 'আপনি ঢুকেছেন।',

  // Answers any step can get.
  refused: 'এই ঠিকানা দিয়ে DeshMap ব্যবহার করা যাবে না।',
  'rate.limited': 'অনেকবার চেষ্টা হয়েছে। {time} পরে আবার চেষ্টা করুন।',
  offline: 'ইন্টারনেট সংযোগ নেই। সংযোগ পেলে আবার চেষ্টা করুন।',
  network: 'সংযোগে সমস্যা হলো। আবার চেষ্টা করুন।',
  'try.again': 'কিছু একটা ঠিকমতো হয়নি। আবার চেষ্টা করুন।',
  'start.again': 'আবার প্রথম থেকে শুরু করুন',
} as const satisfies Record<string, string>;
