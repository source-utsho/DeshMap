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

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —
  // "Post" where it stands on no page, as in the feed: which page is the post for (SPEC C2)?
  'choose.title': 'পোস্টটি কোন পাতার জন্য?',
  'choose.near': '{kind} · এখন আপনার মানচিত্রে',
  'choose.search': 'কাজ, এলাকা, অফিস বা প্রতিষ্ঠান খুঁজুন',
  'choose.search.or': 'অথবা কাজ, এলাকা, অফিস বা প্রতিষ্ঠান খুঁজুন',
  'choose.none': '“{q}” লিখে কিছু পাওয়া যায়নি। অফিস বা প্রতিষ্ঠানের নামের একটি অংশ লিখেও খুঁজতে পারেন।',
  'choose.another': 'অন্য পাতা',

  // — card 14: comments and likes —
  // The box under the comments of a post. The two lines on who sees it and under which name follow SPEC §5 for a post.
  'comment.words': 'আপনার মন্তব্য',
  'comment.over': '{n}টি অক্ষর বেশি হয়েছে',
  'comment.heavy': 'এত চিহ্ন একটি মন্তব্যে ধরে না। একটু ছোট করুন।',
  'comment.everybody': 'পাঠালেই সবাই দেখবেন, “{name}” নামে।',
  'comment.everybody.nameless': 'পাঠালেই সবাই দেখবেন, আপনার বেছে নেওয়া নামে।',
  'comment.send': 'পাঠান',
  'comment.sending': 'মন্তব্য যাচ্ছে…',
  'comment.signedOut': 'আপনি বেরিয়ে গেছেন। মন্তব্য করতে আবার ঢুকুন।',
  'comment.signIn': 'ঢুকুন',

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
