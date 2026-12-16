// Round 2, the location engine's words: "how we know where", methods and bases (docs/LOCATE.md). Owners: L1-L4 (3251-3254).
// Stage 0 created this file with one word so the message index never needs editing; add yours here.
// Rendered by src/lib/loc/how.ts (tests beside it); shown by src/components/work/HowWeKnow.tsx.

export const loc = {
  'title': 'জায়গা কীভাবে জানা গেল',

  // the basis of a pin or a line (docs/LOCATE.md "Badges and words"; tiles carry it as `bs`)
  'basis.typed': 'সঠিক স্থান — রেকর্ডে দেওয়া স্থানাঙ্ক',
  'basis.matched': 'প্রতিষ্ঠানের জায়গা — খোলা মানচিত্রে মেলানো',
  'basis.agent': 'প্রতিষ্ঠানের জায়গা — যন্ত্রে দুবার পড়ে বাছাই করা',
  'basis.citizen': 'সঠিক স্থান — একজন দর্শকের দেখানো, মডারেটরের অনুমোদিত',
  'basis.confirmed': 'সঠিক স্থান — দর্শকেরা নিশ্চিত করেছেন',
  'basis.stretch': 'এই রাস্তার এই অংশে',

  // method 0 and the warehouse's own pins
  'how.typed.title': 'কাজের শিরোনামে স্থানাঙ্ক (অক্ষাংশ ও দ্রাঘিমাংশ) লেখা আছে; দেশম্যাপ তা পড়ে পিন বসিয়েছে।',
  'how.typed.description': 'কাজের বিবরণে স্থানাঙ্ক (অক্ষাংশ ও দ্রাঘিমাংশ) লেখা আছে; দেশম্যাপ তা পড়ে পিন বসিয়েছে।',
  'how.typed.many': 'রেকর্ডে {n}টি জায়গার স্থানাঙ্ক লেখা আছে; প্রতিটিতে একটি পিন।',
  'how.typed.record': 'রেকর্ডে স্থানাঙ্ক (অক্ষাংশ ও দ্রাঘিমাংশ) লেখা আছে; পিন সেখানে।',
  'how.typed.notDrawn': 'রেকর্ডে স্থানাঙ্ক লেখা আছে, কিন্তু পিন বসানো হয়নি: {why}।',
  'how.typed.why.shared_point': 'একই স্থানাঙ্ক অন্য জায়গার কাজেও দেওয়া, তাই এটি সম্ভবত অফিসের দেওয়া একটি সাধারণ স্থানাঙ্ক',
  'how.typed.why.point_on_place_centre': 'স্থানাঙ্কটি একটি এলাকার ঠিক মাঝখানে, কাজের জায়গা নয়',
  'how.typed.why.point_far_from_named_place': 'স্থানাঙ্কটি রেকর্ডে লেখা ইউনিয়ন থেকে ২ কিলোমিটারের বেশি দূরে',
  'how.typed.why.point_far_from_named_upazila': 'স্থানাঙ্কটি রেকর্ডে লেখা উপজেলা থেকে ২ কিলোমিটারের বেশি দূরে',
  'how.typed.why.point_far_from_named_pourashava': 'স্থানাঙ্কটি রেকর্ডে লেখা পৌরসভা থেকে ২ কিলোমিটারের বেশি দূরে',
  'how.typed.why.point_refused_in_work': 'একই কাজের আরেকটি রেকর্ডেও এই স্থানাঙ্ক আছে, আর সেখানে লেখা জায়গা থেকে তা ২ কিলোমিটারের বেশি দূরে',
  'how.typed.why.coarse_point': 'অন্তত একটি স্থানাঙ্ক দশমিকের পর দ্বিতীয় ঘরেই শেষ (যেমন ৯০.৫৩ বা ৯০.৫৩০০), তাতে জায়গাটি শুধু প্রায় ১ কিলোমিটারের মধ্যে বোঝা যায়',

  // method 1 and the warehouse's own road lines
  'how.road.cited': 'শিরোনামে এলজিইডির রাস্তার আইডি {code} দেওয়া আছে; রেখাটি এলজিইডির রাস্তার মানচিত্রে সেই রাস্তা: {road}।',
  'how.road.citedNoName': 'শিরোনামে এলজিইডির রাস্তার আইডি {code} দেওয়া আছে; রেখাটি এলজিইডির রাস্তার মানচিত্রে সেই রাস্তা।',
  'how.road.prefixNamed': 'আইডির প্রথম পাঁচ অঙ্ক {place} কোড; রেকর্ডেও সেই জায়গার নাম আছে।',
  'how.road.prefix': 'আইডির প্রথম পাঁচ অঙ্ক {place} কোড।',
  'how.road.upazila': 'শিরোনামে এলজিইডির রাস্তার আইডি {code} দেওয়া আছে, কিন্তু রাস্তাটি আঁকা হয়নি ({why})। আইডির প্রথম পাঁচ অঙ্ক {place} কোড, তাই কাজটি সেখানে দেখানো হয়েছে।',
  'how.road.why.not_in_map': 'এলজিইডির রাস্তার মানচিত্রে এই আইডি নেই',
  'how.road.why.road_network': 'আইডিটি একটি রাস্তার নয়, অনেক রাস্তার একটি জালের',
  'how.road.why.road_far_from_named_upazila': 'মানচিত্রের রাস্তাটি সেই উপজেলা থেকে দূরে',
  'how.road.why.road_code_scattered_outside_upazila': 'মানচিত্রে এই আইডির অংশগুলো দূরে দূরে ছড়ানো',
  'how.road.record': 'এলজিইডির রাস্তা {code}: এলজিইডির রাস্তার মানচিত্রে এর নাম রেকর্ডে লেখা রাস্তারই নাম, রেখাটি সেই রাস্তা।',
  'how.road.notDrawn.road_name_differs': 'তথ্যসূত্রে কাজটি এলজিইডির রাস্তা {code}-এর সঙ্গে যুক্ত, কিন্তু এলজিইডির রাস্তার মানচিত্রে এই নম্বর অন্য নামের একটি রাস্তার, তাই কোনো রেখা আঁকা হয়নি।',
  'how.road.notDrawn.road_name_unchecked': 'তথ্যসূত্রে কাজটি এলজিইডির রাস্তা {code}-এর সঙ্গে যুক্ত, কিন্তু এলজিইডির রাস্তার মানচিত্রে এই রাস্তার কোনো নাম নেই যা মিলিয়ে দেখা যায়, তাই কোনো রেখা আঁকা হয়নি।',

  'how.agent.site': 'যন্ত্রে দুবার আলাদাভাবে পড়ে এই কাজের জন্য {source}-এ একই জায়গা বাছাই করা হয়েছে: {name}; পিন সেখানে।',
  'how.agent.siteNoName': 'যন্ত্রে দুবার আলাদাভাবে পড়ে এই কাজের জন্য একটি খোলা মানচিত্রে একই জায়গা বাছাই করা হয়েছে; পিন সেখানে।',
  'how.citizen': 'একজন দর্শক জায়গাটি দেখিয়েছেন; একজন মডারেটর তা অনুমোদন করেছেন।',

  // method 2: purchases
  'purchase.none': 'এটি একটি কেনাকাটা; এর কোনো নির্মাণস্থল নেই।',
  // the office's name may be in English (no Bangla name known): it stands after a colon, not inside the sentence
  'purchase.boughtIn': 'যে অফিস কিনেছে: {office}। অফিসটি {place}।',
  'purchase.bought': 'যে অফিস কিনেছে: {office}।',

  // method 3: খোলা মানচিত্রে মেলানো প্রতিষ্ঠান ({place} হলো "পবা উপজেলায়")
  // ("দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে … আর কোনো … নেই": একমাত্র কিনা তা শুধু সেই তথ্যেই মাপা)
  'how.matched.osm': 'শিরোনামে লেখা আছে “{phrase}”। ওপেনস্ট্রিটম্যাপে এটি {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে {place} এই নামে আর কোনো {kind} নেই। পিন সেখানে (মানচিত্রের তথ্য © ওপেনস্ট্রিটম্যাপ অবদানকারীরা)।',
  'how.matched.osmNoPlace': 'শিরোনামে লেখা আছে “{phrase}”। ওপেনস্ট্রিটম্যাপে এটি {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে আশেপাশে এই নামে আর কোনো {kind} নেই। পিন সেখানে (মানচিত্রের তথ্য © ওপেনস্ট্রিটম্যাপ অবদানকারীরা)।',
  'how.matched.deshmap_pin': 'শিরোনামে লেখা আছে “{phrase}”। আরেকটি সরকারি রেকর্ডে {name}-এর স্থানাঙ্ক দেওয়া আছে; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে {place} এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.deshmap_pinNoPlace': 'শিরোনামে লেখা আছে “{phrase}”। আরেকটি সরকারি রেকর্ডে {name}-এর স্থানাঙ্ক দেওয়া আছে; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে আশেপাশে এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.lged_edu': 'শিরোনামে লেখা আছে “{phrase}”। {survey} আছে {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে {place} এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.lged_eduNoPlace': 'শিরোনামে লেখা আছে “{phrase}”। {survey} আছে {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে আশেপাশে এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.survey': 'এলজিইডির {year} সালের স্কুল জরিপে',
  'how.matched.surveyNoYear': 'এলজিইডির স্কুল জরিপে',
  'how.matched.other': 'শিরোনামে লেখা আছে “{phrase}”। একটি খোলা তথ্যভান্ডারে আছে {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে {place} এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.otherNoPlace': 'শিরোনামে লেখা আছে “{phrase}”। একটি খোলা তথ্যভান্ডারে আছে {name}; দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে আশেপাশে এই নামে আর কোনো {kind} নেই। পিন সেখানে।',
  'how.matched.parts': 'শিরোনামে {n}টি জায়গার নাম আছে; প্রতিটিই পাওয়া গেছে, প্রতিটিতে আলাদা পিন।',
  'how.matched.second': 'আলাদা আরেকটি উৎসেও একই জায়গা দেখানো আছে।',
  'how.matched.village': 'শিরোনামে এর গ্রামের নামও আছে।',
  'kind.school': 'বিদ্যালয়',
  'kind.school_primary': 'প্রাথমিক বিদ্যালয়',
  'kind.school_secondary': 'উচ্চ বিদ্যালয়',
  'kind.school_college': 'স্কুল ও কলেজ',
  'kind.college': 'কলেজ',
  'kind.medical_college': 'মেডিকেল কলেজ',
  'kind.madrasa': 'মাদ্রাসা',
  'kind.mosque': 'মসজিদ',
  'kind.eidgah': 'ঈদগাহ',
  'kind.graveyard': 'কবরস্থান',
  'kind.temple': 'মন্দির',
  'kind.church': 'গির্জা',
  'kind.pagoda': 'প্যাগোডা',
  'kind.place_of_worship': 'উপাসনালয়',
  'kind.market': 'বাজার',
  'kind.growth_centre': 'গ্রোথ সেন্টার (বাজার)',
  'kind.ghat': 'ঘাট',
  'kind.uhc': 'উপজেলা স্বাস্থ্য কমপ্লেক্স',
  'kind.community_clinic': 'কমিউনিটি ক্লিনিক',
  'kind.fwc': 'পরিবার কল্যাণ কেন্দ্র',
  'kind.hospital': 'হাসপাতাল',
  'kind.clinic': 'ক্লিনিক',
  'kind.up_office': 'ইউনিয়ন পরিষদ কার্যালয়',
  'kind.upazila_complex': 'উপজেলা কমপ্লেক্স',
  'kind.townhall': 'পরিষদ কার্যালয়',
  'kind.govt_office': 'সরকারি অফিস',
  'kind.other': 'জায়গা',
  // citizen confirmation (method 8). Owner: capture (X4).
  'how.confirmed': '{n} জন দর্শক জানিয়েছেন যে এটাই কাজের জায়গা: “এটাই কি জায়গাটি?” প্রশ্নের উত্তরে, বা পিনের ৩০০ মিটারের মধ্যে তোলা ছবি দিয়ে; মডারেটর প্রতিটি দেখেছেন।',
  'how.review': 'একজন দর্শক জানিয়েছেন পিনটি হয়তো ঠিক জায়গায় নেই; বিষয়টি দেখা হচ্ছে।',
  'how.hidden': 'দুজন দর্শক জানিয়েছেন এই কাজের একটি পিন ভুল জায়গায় ছিল; সেটি আর দেখানো হচ্ছে না।',
  'ask.link': 'এটাই কি জায়গাটি? জানান',
  'basis.confirmedBy': 'সঠিক স্থান · {n} জন নিশ্চিত করেছেন',
} as const satisfies Record<string, string>;
