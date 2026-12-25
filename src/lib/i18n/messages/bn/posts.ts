// Words for reading posts (network step 3, docs/specs/network-3-posts): the post card and the lists,
// the strip, comments and likes, the lines of a hidden or removed post, "My page", the map's sheets.
//
// Each card adds its words under its own marker, so that cards built side by side do not meet. The
// words of SPEC §5 are part of a rule: copied exactly, and marked "SPEC §5". Not in CLIENT_NAMESPACES:
// a page's server part or a lazy part brings them.

export const posts = {
  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —
  // SPEC §5: “নথিতে: {facts}”. RecordStrip draws the facts after the colon.
  'strip.record': 'নথিতে:',
  // A work’s stage on the day of the post, after the stage it has now.
  'strip.thatDay': 'সেদিন: {stage}',

  // — card 4: reading posts —

  // — card 5: the post card and the pages —
  // The section on a page. Its line, and the two under an office’s and a firm’s header: SPEC §5.
  'title': 'পোস্ট',
  'nav': 'পোস্ট ({n})',
  'intro': 'পোস্ট মানুষের নিজের কথা, তাঁদের বেছে নেওয়া নামে। DeshMap আগে থেকে যাচাই করে না।',
  'none': 'এই পাতায় এখনো কোনো পোস্ট নেই।',
  'header.office': 'এই পাতা সরকারি নথি ও মানুষের পোস্ট থেকে তৈরি। এই অফিস এটি চালায় না।',
  'header.firm': 'এই পাতা সরকারি নথি ও মানুষের পোস্ট থেকে তৈরি। এই প্রতিষ্ঠান এটি চালায় না।',
  'older': 'আরও পুরোনো',
  'older.loading': 'পুরোনো পোস্ট আসছে…',
  'older.offline': 'সংযোগ পাওয়া যাচ্ছে না, তাই পুরোনো পোস্ট আনা যায়নি।',
  'older.failed': 'পুরোনো পোস্ট এখন আনা যায়নি। একটু পরে আবার চেষ্টা করুন।',
  // A list ends at the page’s newest 200 (C73).
  'ended': 'এখানে সবচেয়ে নতুন {n}টি পোস্ট দেখানো হলো। তালিকা এখানেই শেষ।',
  // One post. “A citizen” and the two lines under a photo: SPEC §5.
  'by': 'পোস্ট করেছেন {name}',
  'nobody': 'একজন নাগরিক',
  'about': 'যে পাতার জন্য পোস্ট:',
  'gone': 'এই পাতাটি এখন আর নথিতে নেই।',
  'photo.place': 'তোলার জায়গা: {place}, ফোনের অবস্থান অনুযায়ী',
  'photo.site': 'কাজের জায়গায় তোলা, ফোনের অবস্থান অনুযায়ী',
  'photo.alt': 'ছবি, তুলেছেন {name}',
  'photo.alt.of': 'ছবি {n}/{total}, তুলেছেন {name}',
  'photo.before': 'কাজের আগে',
  'photo.during': 'কাজ চলাকালে',
  'photo.after': 'কাজ শেষে',
  'likes': '{n}টি লাইক',
  'comments': '{n}টি মন্তব্য',
  'comments.none': 'এখনো মন্তব্য নেই',
  // The way to a post’s own address, where its comments are, while there are none.
  'comments.open': 'মন্তব্য',
  // The menu of a post, and taking away one’s own.
  'menu': 'এই পোস্টের মেনু',
  'delete': 'মুছে ফেলুন',
  'delete.title': 'পোস্টটি মুছে ফেলবেন?',
  'delete.what': 'পোস্টটি, এর ছবি, মন্তব্য ও লাইক সবার জন্য একেবারে মুছে যাবে। পরে আর ফেরানো যাবে না।',
  'delete.keep': 'রেখে দিন',
  'delete.yes': 'হ্যাঁ, মুছে ফেলুন',
  'delete.done': 'আপনার পোস্টটি মুছে ফেলা হয়েছে।',
  'delete.gone': 'পোস্টটি আর নেই।',
  'delete.signedOut': 'আপনি বেরিয়ে গেছেন। আবার ঢুকে তারপর মুছুন।',
  'delete.signIn': 'ঢুকুন',
  'delete.notYours': 'পোস্টটি মুছে যায়নি: এখানে এখন অন্য একজন সদস্য ঢুকে আছেন, পোস্টটি তাঁর নয়।',
  'delete.limit': 'অনেকবার চেষ্টা হয়েছে। {time} পরে আবার চেষ্টা করুন।',
  'delete.offline': 'ইন্টারনেট সংযোগ নেই। সংযোগ পেলে আবার চেষ্টা করুন।',
  'delete.network': 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। আবার চেষ্টা করুন।',
  'delete.failed': 'কিছু একটা কাজ করেনি। আবার চেষ্টা করুন।',
  // A post at its own address (card 5b). Under the strip, hidden, removed: SPEC §5.
  'strip.says': 'নথি যা বলে তা-ই দেখানো হলো। কেন দেরি বা কার দোষ, নথি তা বলে না।',
  'hidden': 'এই পোস্টটি ঢেকে রাখা হয়েছে, যতক্ষণ না একজন মডারেটর দেখেন।',
  'removed': 'একজন মডারেটর এই পোস্টটি সরিয়ে দিয়েছেন।',
  // To its author, over the post; the second line follows “hidden” or “waiting”.
  'waiting': 'এই পোস্টটি একজন মডারেটর দেখার অপেক্ষায় আছে।',
  'onlyYou': 'এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
  // The title of the browser’s tab: of a post everybody may read, and of any other.
  'address.title': 'পোস্ট: {page}',
  'address.closed': 'পোস্ট',
  // After its author deleted it there.
  'address.toPage': 'যে পাতায় ছিল, সেখানে যান',

  // — card 6: join before acting —

  // — card 7: the post sheet —

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  // In the menu of one’s own post with photos.
  'blur': 'ছবির অংশ ঝাপসা করুন',
  'blur.which': 'কোন ছবির?',
  'blur.photo': 'ছবি {n}/{total}',

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

  // — card 14: comments and likes —
  // The heart (SPEC C32): the word while there is no like, and for a screen reader what a tap does. The
  // line over the Join sheet when a visitor taps it; the same for a comment.
  'like': 'লাইক',
  'like.do': 'এই পোস্টে লাইক দিন',
  'like.lead': 'লাইক দিতে DeshMap-এ যোগ দিন। কে লাইক দিয়েছেন, তা কাউকে দেখানো হয় না।',
  'comment.lead': 'মন্তব্য করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম মন্তব্যের পাশে থাকবে।',
  'comment.button': 'মন্তব্য লিখুন',
  'comment.sent': 'মন্তব্য হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।',
  'comments.more': 'আরও মন্তব্য',
  'comments.loading': 'আরও মন্তব্য আসছে…',
  // The list ends after ten parts (C73).
  'comments.ended': 'এখানে প্রথম {n}টি মন্তব্য দেখানো হলো। তালিকা এখানেই শেষ।',
  'comment.delete.title': 'মন্তব্যটি মুছে ফেলবেন?',
  'comment.delete.what': 'মন্তব্যটি সবার জন্য একেবারে মুছে যাবে। পরে আর ফেরানো যাবে না।',
  'comment.delete.done': 'আপনার মন্তব্যটি মুছে ফেলা হয়েছে।',
  'comment.delete.gone': 'মন্তব্যটি আর নেই।',
  'comment.delete.notYours': 'মন্তব্যটি মুছে যায়নি: এখানে এখন অন্য একজন সদস্য ঢুকে আছেন, মন্তব্যটি তাঁর নয়।',
  // Why a like or a comment did not go through. No connection, too many tries and the rest: “delete.offline”, “delete.limit”, …
  'act.signedOut': 'আপনি বেরিয়ে গেছেন। আগে আবার ঢুকুন।',
  'act.blocked': 'এই ফোন বা অ্যাকাউন্ট থেকে লাইক ও মন্তব্য করা বন্ধ আছে।',
  'act.gone': 'পোস্টটি এখন আর সবার জন্য খোলা নেই।',
  'act.day': 'এক দিনে যত মন্তব্য করা যায়, তা হয়ে গেছে। {time} পরে আবার মন্তব্য করতে পারবেন।',

  // — card 15: My page and the way to it —

  // — card 16: latest posts on the map’s sheets —
  // Under what the sheet of a work or a place shows (C26), and the way to the page’s own section.
  'sheet.title': 'মানুষের সবশেষ পোস্ট',
  'sheet.all': 'এই পাতার সব পোস্ট',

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
