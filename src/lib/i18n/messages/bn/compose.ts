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

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —

  // — card 10: the camera-first flow —

  // — card 11: the old forms close —

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —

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
