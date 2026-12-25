// Words for writing (network step 3, docs/specs/network-3-posts): the post sheet, the camera, the blur
// editor, the comment box, the line a visitor reads before joining.
//
// Each card adds its words under its own marker, so that cards built side by side do not meet. The
// words of SPEC §5 are part of a rule: copied exactly, and marked "SPEC §5". Not in CLIENT_NAMESPACES:
// a page's server part or a lazy part brings them.

export const compose = {
  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —

  // — card 4: reading posts —

  // — card 5: the post card and the pages —

  // — card 6: join before acting —
  'post.button': 'পোস্ট করুন', // SPEC C2
  'lead.post': 'পোস্ট করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম পোস্টের পাশে থাকবে।', // SPEC §5
  // SPEC §5, on a work's page, under "Have you seen this work yourself?" (contrib entry.heading).
  'entry.note': 'যা দেখেছেন লিখুন। আপনার পোস্ট এই পাতায় থাকবে, আপনার বেছে নেওয়া নামে।',
  'entry.map': 'অথবা মানচিত্রে সাহায্য করুন। একজন মডারেটর দেখে অনুমোদন দিলে তবেই সবাই দেখতে পাবেন।',

  // — card 7: the post sheet —
  'sheet.page': 'যে পাতার জন্য:',
  'sheet.words': 'যা দেখেছেন বা জানেন, লিখুন',
  'sheet.over': '{n}টি অক্ষর বেশি হয়েছে',
  'sheet.heavy': 'এত চিহ্ন একটি পোস্টে ধরে না। একটু ছোট করুন।',
  'sheet.everybody': 'পোস্ট করলেই সবাই দেখবেন, “{name}” নামে।', // SPEC §5
  'sheet.everybody.nameless': 'পোস্ট করলেই সবাই দেখবেন, আপনার বেছে নেওয়া নামে।',
  'sheet.private': 'সাধারণ কোনো মানুষের ফোন নম্বর, পরিচয়পত্র নম্বর বা বাড়ির ঠিকানা লিখবেন না।', // SPEC §5
  'sheet.rules': 'পোস্টের নিয়ম', // SPEC C52
  'sheet.sending': 'পোস্ট হচ্ছে…',
  'sheet.sent': 'পোস্ট হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।', // SPEC §5, "After posting"
  'sheet.sent.notShown': 'পোস্টটি DeshMap পেয়েছে। এখন সবাই দেখতে পাচ্ছেন না।',
  'sheet.see': 'আপনার পোস্টটি দেখুন',
  // What can go wrong. No line says that nothing was posted when no answer came: nobody knows.
  'sheet.offline': 'ইন্টারনেট সংযোগ নেই। আপনার লেখা এখানেই আছে, সংযোগ পেলে আবার চেষ্টা করুন।',
  'sheet.network': 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। আবার চেষ্টা করুন: পোস্ট একটিই হবে।',
  'sheet.failed': 'কিছু একটা কাজ করেনি। আপনার লেখা এখানেই আছে, আবার চেষ্টা করুন।',
  'sheet.later': 'পোস্টটি হয়তো যায়নি। একই পাতায় আবার “পোস্ট করুন” চাপুন: আপনার লেখা রাখা আছে।',
  'sheet.nameless': 'আপনার নাম আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  'sheet.signedOut': 'আপনি বেরিয়ে গেছেন। পোস্ট করতে আবার ঢুকুন।',
  'sheet.wordsStay': 'আপনার লেখা হারাবে না।',
  'sheet.signIn': 'ঢুকুন',
  'sheet.blocked': 'এই ফোন বা অ্যাকাউন্ট থেকে পোস্ট করা বন্ধ আছে।',
  'sheet.gone': 'এই পাতাটি এখন আর নথিতে নেই, তাই এখানে পোস্ট করা যাচ্ছে না।',
  'sheet.hour': 'এক ঘণ্টায় যত পোস্ট করা যায়, তা হয়ে গেছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.day': 'এক দিনে যত পোস্ট করা যায়, তা হয়ে গেছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.address': 'এই ইন্টারনেট সংযোগ থেকে অনেকবার চেষ্টা হয়েছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.tonight': 'আজ {time}',

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  // The blur editor. “blur.forGood” stands there before a photo of a post is blurred, “blur.onPhone” before one is sent.
  'blur.photo': 'ছবি, যার ওপর দাগ দেওয়া যায়',
  'blur.hint': 'যে অংশ ঝাপসা করতে চান, তার ওপর আঙুল টানুন। দাগ তুলতে দাগের ওপর চাপ দিন।',
  'blur.keys': 'তীর চিহ্নের বোতামে দাগটি সরে, + ও - বোতামে বড় বা ছোট হয়।',
  'blur.mark': 'ঝাপসা অংশ {n}, সরিয়ে দিন',
  'blur.undo': 'শেষটি তুলুন',
  'blur.add': 'দাগ যোগ করুন',
  'blur.count': '{n}টি অংশ ঝাপসা হবে।',
  'blur.full': 'একবারে এর বেশি নয়। বাকিটা পরে আবার করতে পারবেন।',
  'blur.forGood': 'এরপর পরিষ্কার ছবিটি একেবারে মুছে যাবে, আর ফেরানো যাবে না।',
  'blur.onPhone': 'পরিষ্কার ছবিটি আপনার ফোন থেকে কোথাও যায় না।',
  'blur.yes': 'এই অংশগুলো ঝাপসা করুন',
  'blur.use': 'ঠিক আছে',
  'blur.busy': 'ঝাপসা হচ্ছে…',
  'blur.done': 'ঝাপসা করা হয়েছে। পরিষ্কার ছবিটি আর নেই।',
  // Said on the page when the sheet was closed before the answer came.
  'blur.late': 'ছবিটি হয়তো ঝাপসা হয়নি। পোস্টের মেনু থেকে আবার চেষ্টা করুন।',
  'blur.missing': 'ছবিটি আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
  // What can go wrong. No line says that nothing was blurred when no answer came: nobody knows.
  'blur.signedOut': 'আপনি বেরিয়ে গেছেন। আবার ঢুকে এখানে ফিরে আসুন, দাগগুলো থাকবে।',
  'blur.signIn': 'ঢুকুন',
  'blur.blocked': 'এই ফোন বা অ্যাকাউন্ট থেকে ছবি বদলানো বন্ধ আছে। পোস্টটি মুছে ফেলতে পারবেন।',
  'blur.gone': 'ছবিটি আর নেই, অথবা এখানে এখন অন্য একজন সদস্য ঢুকে আছেন।',
  'blur.offline': 'ইন্টারনেট সংযোগ নেই। দাগগুলো এখানেই আছে, সংযোগ পেলে আবার চেষ্টা করুন।',
  'blur.network': 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। দাগগুলো এখানেই আছে, আবার চেষ্টা করুন।',
  'blur.failed': 'কিছু একটা কাজ করেনি। দাগগুলো এখানেই আছে, আবার চেষ্টা করুন।',
  'blur.limit': 'অনেকবার চেষ্টা হয়েছে। {time} পরে আবার চেষ্টা করুন।',

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —

  // — card 15: My page and the way to it —

  // — card 16: latest posts on the map’s sheets —

  // — card 17: part 2 data, reports —

  // — card 18: reporting on screen, hidden lines —

  // — card 19: removal requests on the server —

  // — card 20: the removal form and the private link —

  // — card 21: blur requests —

  // — card 22: each moderator signs in as themselves —

  // — card 23: one queue on a phone —

  // — card 24: the item and the spot —

  // — card 25: the moderator’s acts on the server —

  // — card 26: the acts on screen —

  // — card 27: told and heard once —

  // — card 28: alerts at once —

  // — card 29: the hold —

  // — card 30: the rules for posts —

  // — card 31: Terms and Privacy —

  // — card 32: leaving, the member’s choice —

  // — card 33: docs —
} as const;
