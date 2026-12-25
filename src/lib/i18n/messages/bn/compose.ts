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
  'sheet.another': 'এখানে এখন অন্য একজন সদস্য ঢুকে আছেন। পোস্ট করার আগে নামটি দেখে নিন।',
  // An answer was lost, and what was sent had been changed by the next try.
  'sheet.already': 'আগের একটি চেষ্টা আসলে পোস্ট হয়ে গেছে, তখন যেমন ছিল তেমনই। এরপর যা বদলেছেন, তা ওই পোস্টে নেই। এখন “পোস্ট করুন” চাপলে এটি আরেকটি পোস্ট হবে।',
  'sheet.blocked': 'এই ফোন বা অ্যাকাউন্ট থেকে পোস্ট করা বন্ধ আছে।',
  'sheet.gone': 'এই পাতাটি এখন আর নথিতে নেই, তাই এখানে পোস্ট করা যাচ্ছে না।',
  'sheet.hour': 'এক ঘণ্টায় যত পোস্ট করা যায়, তা হয়ে গেছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.day': 'এক দিনে যত পোস্ট করা যায়, তা হয়ে গেছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.address': 'এই ইন্টারনেট সংযোগ থেকে অনেকবার চেষ্টা হয়েছে। {time} থেকে আবার পোস্ট করতে পারবেন।',
  'sheet.tonight': 'আজ {time}',

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  // Photos in the post sheet.
  'photo.add': 'ছবি যোগ করুন',
  'photo.title': 'ছবি',
  'photo.nth': 'ছবি {n}',
  'photo.when': 'ছবি {n} কখনকার?',
  'photo.before': 'আগে',
  'photo.during': 'চলাকালে',
  'photo.after': 'শেষে',
  'photo.blur': 'ঝাপসা করুন',
  'photo.blur.nth': 'ছবি {n}-এর অংশ ঝাপসা করুন',
  'photo.remove': 'বাদ দিন',
  'photo.remove.nth': 'ছবি {n} বাদ দিন',
  'photo.sending': '{total}টির মধ্যে ছবি {n} যাচ্ছে…',
  'photo.offline': 'ইন্টারনেট সংযোগ নেই। সবই এখানে আছে, সংযোগ পেলে আবার চেষ্টা করুন।',
  'photo.failed': 'কিছু একটা কাজ করেনি। সবই এখানে আছে, আবার চেষ্টা করুন।',
  'photo.gone.left': 'পাতা ছেড়ে যাওয়ায় ছবিগুলো আর নেই। চাইলে আবার তুলুন।',
  'photo.gone.another': 'ছবিগুলো আর নেই: অন্য একজন সদস্য ঢুকে থাকার সময় সেগুলো তোলা হয়েছিল।',
  'photo.stay': 'ছবিগুলো থাকবে শুধু এই পাতা খোলা থাকা পর্যন্ত। Facebook দিয়ে ঢুকলে পাতাটি ছেড়ে যেতে হয়।',
  'photo.hour': 'এক ঘণ্টায় যত ছবি দেওয়া যায়, তা হয়ে গেছে। {time} থেকে আবার ছবি দিতে পারবেন। ছবি বাদ দিলে লেখা এখনই পোস্ট করা যায়।',
  'photo.unsent': 'আপনার অনেক ছবি DeshMap-এ এসেছে, কিন্তু পোস্ট হয়নি। এক দিন পর সেগুলো মুছে যায়, তারপর আবার ছবি দিতে পারবেন। ছবি বাদ দিলে লেখা এখনই পোস্ট করা যায়।',
  // The server does not take one of them, and says why.
  'photo.refused.unusable': 'ছবি {n} DeshMap নিতে পারছে না। এটি বাদ দিন, চাইলে আবার তুলুন।',
  'photo.refused.position': 'ছবি {n} পোস্ট করা যাচ্ছে না: এর অবস্থান পড়া যাচ্ছে না। বাদ দিয়ে আবার তুলুন।',
  'photo.refused.outside': 'ছবি {n} পোস্ট করা যাচ্ছে না: ফোনের অবস্থান অনুযায়ী এটি বাংলাদেশের বাইরে তোলা। বাকিটা পোস্ট করতে এটি বাদ দিন।',
  'photo.refused.rough': 'ছবি {n} পোস্ট করা যাচ্ছে না: এর অবস্থান যথেষ্ট নির্ভুল নয়। বাদ দিয়ে খোলা জায়গায় আবার তুলুন।',
  'photo.refused.stale': 'ছবি {n} পোস্ট করা যাচ্ছে না: ছবি তোলার সময় এর অবস্থান পুরোনো ছিল। বাদ দিয়ে আবার তুলুন।',
  'photo.refused.clock': 'ছবি {n} পোস্ট করা যাচ্ছে না: DeshMap-এর ঘড়িতে এর সময় এখনো আসেনি। এই ফোনে এখন {time}। তা ভুল হলে ফোনের ঘড়ি ঠিক করুন, তারপর ছবিটি বাদ দিয়ে আবার তুলুন।',
  'photo.refused.old': 'ছবি {n} পোস্ট করা যাচ্ছে না: DeshMap-এর ঘড়িতে এটি এক দিনের বেশি আগের। এই ফোনে এখন {time}। তা ভুল হলে ফোনের ঘড়ি ঠিক করুন, তারপর ছবিটি বাদ দিয়ে আবার তুলুন।',
  // The camera, and the way to it. No line here may say that the position stays on the phone: it goes with the photo.
  'camera.rule': 'ছবির জন্য ফোনের অবস্থান লাগে। অবস্থান না দিলে শুধু লেখা পোস্ট করা যায়।', // SPEC §5
  'camera.sent': 'ছবির সাথে আপনার ফোনের সঠিক অবস্থান DeshMap-এ যায়। সবাই দেখেন শুধু ইউনিয়ন বা উপজেলার নাম; সঠিক জায়গাটি দেখেন শুধু মডারেটর।', // SPEC §5
  'camera.live': 'শুধু সরাসরি ক্যামেরা। গ্যালারির পুরোনো ছবি নেওয়া হয় না।', // SPEC §5
  'camera.open': 'ক্যামেরা খুলুন',
  'camera.title': 'ক্যামেরা',
  'camera.picture': 'ক্যামেরা এখন যা দেখছে',
  'camera.shutter': 'ছবি তুলুন',
  'camera.done': 'ঠিক আছে',
  'camera.looking': 'ফোনের অবস্থান খোঁজা হচ্ছে…',
  'camera.starting': 'ক্যামেরা খোলা হচ্ছে…',
  'camera.ready': 'গোল বোতামে চাপ দিলে ছবি উঠবে। একটি পোস্টে {n}টি পর্যন্ত।',
  'camera.taken': '{total}টির মধ্যে {n}টি ছবি তোলা হয়েছে।',
  'camera.full': '{n}টি ছবি তোলা হয়েছে। একটি পোস্টে এর বেশি নয়।',
  'camera.wait.old': 'ফোনের শেষ অবস্থানটি {n} সেকেন্ডের বেশি পুরোনো। নতুনটির অপেক্ষা…',
  'camera.wait.rough': 'ফোনের অবস্থান এখনো মোটামুটি (± {distance})। লাগে ± {limit} বা তার চেয়ে ভালো। অপেক্ষা…',
  'camera.wait.outside': 'ফোনের অবস্থান এখন বাংলাদেশের বাইরে, তাই ছবি তোলা যাচ্ছে না।',
  'camera.m': '{n} মিটার',
  'camera.km': '{n} কিলোমিটার',
  // Why there is no camera. That words can be posted is said by “camera.rule”, which stands above.
  'camera.no.refused': 'ফোনের অবস্থান নেওয়ার অনুমতি নেই, তাই ছবি তোলা যাচ্ছে না। অনুমতি দিতে ব্রাউজারের ঠিকানার পাশের চিহ্নে চাপুন, “অবস্থান” চালু করুন, তারপর আবার চেষ্টা করুন।',
  'camera.no.nowhere': 'ফোনের অবস্থান পাওয়া গেল না, তাই ছবি তোলা যাচ্ছে না। খোলা জায়গায় বা জানালার পাশে গিয়ে আবার চেষ্টা করুন।',
  'camera.no.rough': 'ফোনের অবস্থান বেশি মোটামুটি (± {distance}), তাই ছবি তোলা যাচ্ছে না। লাগে ± {limit} বা তার চেয়ে ভালো। ফোনের সঠিক অবস্থানের অনুমতি দিয়ে খোলা জায়গায় আবার চেষ্টা করুন।',
  'camera.no.outside': 'ফোনের অবস্থান বাংলাদেশের বাইরে, তাই ছবি তোলা যাচ্ছে না।',
  'camera.no.cameraRefused': 'ক্যামেরার অনুমতি নেই, তাই ছবি তোলা যাচ্ছে না। অনুমতি দিতে ব্রাউজারের ঠিকানার পাশের চিহ্নে চাপুন, “ক্যামেরা” চালু করুন, তারপর আবার চেষ্টা করুন।',
  'camera.no.noCamera': 'এই ফোনে বা কম্পিউটারে কোনো ক্যামেরা পাওয়া গেল না, তাই ছবি তোলা যাচ্ছে না।',
  'camera.no.cameraBroken': 'ক্যামেরা খোলা গেল না, অথবা বন্ধ হয়ে গেছে। অন্য কোনো অ্যাপ ক্যামেরা ব্যবহার করলে সেটি বন্ধ করে আবার চেষ্টা করুন।',
  'camera.no.otherBrowser': 'এখানে ক্যামেরা খোলা যায় না। ছবি দিতে DeshMap আপনার ফোনের নিজের ব্রাউজারে (যেমন Chrome) খুলুন।',
  // The blur editor. What it says of the clear picture: “blur.forGood” of a photo in a post, “blur.onPhone” of one that was never sent, “blur.wasSent” of one that a first try had sent, “blur.unheard” when no answer to that came.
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
  'blur.wasSent': 'আগের চেষ্টায় পরিষ্কার ছবিটি DeshMap-এ গেছে। সেখান থেকেও সেটি একেবারে মুছে যাবে, আর ফেরানো যাবে না।',
  'blur.unheard': 'আগের চেষ্টায় পরিষ্কার ছবিটি DeshMap-এ গিয়ে থাকতে পারে। সেটি কোনো পোস্টে নেই, আর কেউ দেখেন না, এক দিন পর মুছে যায়।',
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
  // The question (SPEC C15), and what is offered under it. “which.rough”: no list of works by a position that could mean another one.
  'which.title': 'কোন কাজের ছবি?', // SPEC C15
  'which.photo': 'এইমাত্র তোলা ছবি',
  'which.looking': 'ছবির কাছের কাজগুলো খোঁজা হচ্ছে…',
  'which.near': 'ছবি তোলার জায়গার কাছে',
  'which.distance.m': 'প্রায় {n} মিটার দূরে',
  'which.distance.near': 'খুব কাছে',
  'which.more': 'আরও {n}টি দেখুন',
  'which.nothing': 'ছবি তোলার জায়গার ৩০০ মিটারের মধ্যে এমন কোনো কাজ নেই, যার সঠিক জায়গা জানা। নিচে খুঁজে কাজটি বাছুন।',
  'which.rough': 'ছবি তোলার সময় ফোনের অবস্থান মোটামুটি ছিল (± {distance}), তাই কাছের কাজ বলা যায় না। নিচে খুঁজে কাজটি বাছুন।',
  'which.failed': 'কাছের কাজগুলো আনা যায়নি। আবার চেষ্টা করুন, অথবা নিচে খুঁজে কাজটি বাছুন।',
  'which.road': 'যেসব কাজের শিরোনামে এই সড়কের নাম আছে: {road}',
  'which.road.basis': 'ছবিটি এই সড়কে তোলা, এলজিইডির সড়ক মানচিত্র অনুযায়ী। এসব কাজের সঠিক জায়গা জানা নেই: ছবিটি যে কাজের, শুধু সেটিই বাছুন।',
  'which.road.all': 'সব মিলিয়ে {n}টি: বাকিগুলো নিচে খুঁজে নিন।',
  'which.search': 'কাজ খুঁজুন',
  'which.search.or': 'অথবা কাজ খুঁজুন',
  'which.notFound': '“{q}” লিখে কোনো কাজ পাওয়া যায়নি। কাজের নাম, রাস্তা বা প্রতিষ্ঠানের নামের একটি অংশ লিখেও খুঁজতে পারেন।',
  'which.none': 'এগুলোর কোনোটাই নয়', // SPEC C15
  'which.none.note': 'পোস্টটি তখন থাকবে সেই ইউনিয়ন বা উপজেলার পাতায়, যেখানে ছবিটি তোলা।',
  // The page of such a post, in the place of its name: only the server knows which it is.
  'here.name': 'যে ইউনিয়ন বা উপজেলায় ছবিটি তোলা',
  'here.needsPhoto': 'ছবি না থাকলে এলাকাটি জানা যায় না। আবার ছবি তুলুন, অথবা অন্য পাতা বাছুন।',
  // The work's site.
  'pin.label': 'এখানেই পিন দিন', // SPEC C16
  'pin.then': 'মডারেটর অনুমোদন দিলে মানচিত্রে কাজটি এই জায়গায় দেখানো হবে।', // SPEC §5
  // “.nth”: with several photos.
  'pin.spot': 'জায়গাটি: ছবি তোলার সময় ফোন যেখানে ছিল, প্রায় {m} মিটার পর্যন্ত নির্ভুল।',
  'pin.spot.nth': 'জায়গাটি: ছবি {n} তোলার সময় ফোন যেখানে ছিল, প্রায় {m} মিটার পর্যন্ত নির্ভুল।',
  'pin.rough': 'ছবি তোলার সময় ফোনের অবস্থান মোটামুটি ছিল (± {m} মিটার): পিনের জন্য যথেষ্ট নির্ভুল নয়। খোলা জায়গায় গিয়ে আরেকটি ছবি তুলুন।',
  'pin.rough.nth': 'ছবি {n} তোলার সময় ফোনের অবস্থান মোটামুটি ছিল (± {m} মিটার): পিনের জন্য যথেষ্ট নির্ভুল নয়। খোলা জায়গায় গিয়ে আরেকটি ছবি তুলুন।',
  'site.question': 'এটাই কি জায়গাটি?', // contrib “confirm.question”
  'site.yes': 'হ্যাঁ, এটাই',
  'site.no': 'না',
  'site.not_sure': 'নিশ্চিত নই',
  'site.note': 'উত্তরটি পোস্টের পরপর যায়। একজন মডারেটর দেখার পর তবেই গোনা হয়।',
  // Under “Posted”.
  'sent.pin.waits': 'আপনার পিনটি একজন মডারেটরের যাচাইয়ের অপেক্ষায় আছে।',
  'sent.pin.notTaken': 'পিনটি নেওয়া হয়নি। পোস্টটি পিন ছাড়াই আছে।',
  'sent.site.going': 'জায়গা নিয়ে আপনার উত্তরটি পাঠানো হচ্ছে…',
  'sent.site.waits': 'জায়গা নিয়ে আপনার উত্তরটি একজন মডারেটরের যাচাইয়ের অপেক্ষায় আছে।',
  'sent.site.already': 'এই জায়গা নিয়ে আপনি আগেই উত্তর দিয়েছেন, তাই নতুন উত্তরটি নেওয়া হয়নি।',
  'sent.site.failed': 'জায়গা নিয়ে আপনার উত্তরটি পাঠানো যায়নি। পোস্টটি ঠিকই আছে।',
  'sent.site.unheard': 'সংযোগ ভেঙে গেছে, তাই জায়গা নিয়ে আপনার উত্তরটি পৌঁছেছে কি না জানা যায়নি। পোস্টটি ঠিকই আছে।',
  // At the camera view's shutter and on /capture.
  'shot.joined': 'আপনি ঢুকেছেন। এখন ছবি তুলতে পারেন।',
  'shot.finish': 'পোস্টটি শেষ করুন',

  // — card 11: the old forms close —
  // পুরোনো ছবি বা খবরের ফর্মের ঠিকানায়।
  'closed.form': 'কাজের ছবি আর খবর এখন পোস্ট হিসেবে দেওয়া হয়। পোস্ট করলেই সবাই দেখবেন, আপনার বেছে নেওয়া নামে।',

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
  'comment.another': 'এখানে এখন অন্য একজন সদস্য ঢুকে আছেন। পাঠানোর আগে নামটি দেখে নিন।',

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
