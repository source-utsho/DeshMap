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
  // The link on every screen, and what its mark says.
  'me': 'আমার পাতা',
  'me.news': 'নতুন কিছু আছে',
  // What the member posted and commented, in every state, on “My page”. A hidden comment: SPEC §5.
  'mine.title': 'আমার পোস্ট ও মন্তব্য',
  'mine.settings': 'অ্যাকাউন্ট ও সেটিংস',
  'mine.none': 'আপনি এখনো কোনো পোস্ট বা মন্তব্য করেননি।',
  'mine.failed': 'এই মুহূর্তে আপনার পোস্ট ও মন্তব্য দেখানো যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।',
  'mine.asleep': 'এখানকার বোতামগুলো এখনো কাজ করছে না, কারণ পাতার একটি অংশ আসেনি। সেটি আবার আনার চেষ্টা চলছে।',
  'mine.start': 'পোস্ট করতে ফিডে যান',
  'mine.news': 'আপনার জন্য নতুন',
  'mine.all': 'সব পোস্ট ও মন্তব্য',
  'mine.post': 'আপনার পোস্ট',
  'mine.comment': 'আপনার মন্তব্য',
  'mine.comment.on': 'যে পাতার পোস্টে মন্তব্য:',
  'mine.comment.closed': 'যে পোস্টে মন্তব্যটি করেছেন, সেটি এখন সবার জন্য খোলা নেই। তাই মন্তব্যটিও কেউ দেখছেন না।',
  'mine.public': 'সবাই দেখতে পাচ্ছেন।',
  'comment.hidden': 'এই মন্তব্যটি ঢেকে রাখা হয়েছে, যতক্ষণ না একজন মডারেটর দেখেন।',
  'comment.waiting': 'এই মন্তব্যটি একজন মডারেটর দেখার অপেক্ষায় আছে।',
  'comment.removed': 'একজন মডারেটর এই মন্তব্যটি সরিয়ে দিয়েছেন।',
  // By which rule it was removed. One sentence for each rule of SPEC §7 that a post can break.
  'mine.rule': 'যে নিয়মে: {rule}',
  'rule.subject': 'পোস্ট হবে সরকারি কাজ, সরকারি টাকা ও নাগরিক বিষয় নিয়ে; রোজকার খবর বা বিজ্ঞাপন নয়।',
  'rule.private': 'সাধারণ কোনো মানুষের ফোন নম্বর, পরিচয়পত্র নম্বর বা বাড়ির ঠিকানা লেখা যাবে না।',
  'rule.hate': 'বিদ্বেষ, হুমকি বা অশ্লীল কিছু লেখা যাবে না।',
  'rule.pretend': 'অন্য কোনো মানুষ, প্রতিষ্ঠান, অফিস বা DeshMap সাজা যাবে না।',
  'rule.photo': 'ছবি হবে কাজের, মানুষের নয়; নিষেধ থাকলে ছবি তোলা যাবে না।',
  'rule.crime': 'নাম ধরে কাউকে অপরাধী বললে আদালতের নথি, নিরীক্ষা প্রতিবেদন বা সংবাদ দেখাতে হবে।',
  'rule.other': 'পোস্টের নিয়মের সাথে মেলে না।',
  // What a member was told, with its time beside it. “removal_asked”: SPEC §5.
  'mine.told': 'আপনাকে যা জানানো হয়েছে',
  'mine.told.before': 'আগে যা জানানো হয়েছে',
  'mine.fresh': 'নতুন',
  'mine.note': 'মডারেটর লিখেছেন: “{note}”',
  'told.hidden': 'সদস্যরা জানানোর পর পোস্টটি ঢেকে রাখা হয়েছে, যেন একজন মডারেটর দেখতে পারেন।',
  'told.hidden.comment': 'সদস্যরা জানানোর পর মন্তব্যটি ঢেকে রাখা হয়েছে, যেন একজন মডারেটর দেখতে পারেন।',
  'told.removed': 'একজন মডারেটর পোস্টটি সরিয়ে দিয়েছেন।',
  'told.removed.comment': 'একজন মডারেটর মন্তব্যটি সরিয়ে দিয়েছেন।',
  'told.blurred': 'পোস্টের ছবির একটি জায়গা ঝাপসা করা হয়েছে।',
  'told.removal_asked': 'কেউ এই পোস্টটি সরাতে বলেছেন। একজন মডারেটর এক দিনের মধ্যে সিদ্ধান্ত দেবেন। আপনি মডারেটরকে একবার লিখতে পারেন।',
  'told.removal_asked.comment': 'কেউ এই মন্তব্যটি সরাতে বলেছেন। একজন মডারেটর এক দিনের মধ্যে সিদ্ধান্ত দেবেন। আপনি মডারেটরকে একবার লিখতে পারেন।',
  'told.put_back': 'একজন মডারেটর দেখে পোস্টটি রেখে দিয়েছেন।',
  'told.put_back.comment': 'একজন মডারেটর দেখে মন্তব্যটি রেখে দিয়েছেন।',
  'told.let_through': 'একজন মডারেটর দেখে পোস্টটি সবার জন্য প্রকাশ করেছেন।',
  'told.let_through.comment': 'একজন মডারেটর দেখে মন্তব্যটি সবার জন্য প্রকাশ করেছেন।',
  'told.refused': 'একজন মডারেটর দেখে পোস্টটি প্রকাশ করেননি।',
  'told.refused.comment': 'একজন মডারেটর দেখে মন্তব্যটি প্রকাশ করেননি।',
  // To a member who had reported somebody else’s.
  'told.report_decided': 'আপনি একটি পোস্টের কথা জানিয়েছিলেন। একজন মডারেটর দেখে সেটি রেখে দিয়েছেন।',
  'told.report_decided.comment': 'আপনি একটি মন্তব্যের কথা জানিয়েছিলেন। একজন মডারেটর দেখে সেটি রেখে দিয়েছেন।',
  'told.report_removed': 'আপনি একটি পোস্টের কথা জানিয়েছিলেন। একজন মডারেটর সেটি সরিয়ে দিয়েছেন।',
  'told.report_removed.comment': 'আপনি একটি মন্তব্যের কথা জানিয়েছিলেন। একজন মডারেটর সেটি সরিয়ে দিয়েছেন।',
  // What was sent for a moderator to approve, below: pins and site checks, which go on, and the rest from before.
  'mine.map': 'মানচিত্রের জন্য পাঠানো',
  'mine.before': 'পোস্ট চালুর আগে পাঠানো',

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
