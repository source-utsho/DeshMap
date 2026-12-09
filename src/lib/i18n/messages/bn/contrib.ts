// Citizens' pins, photos and reports, sign-in and /me (docs/SPEC.md §8). Owner: the contributions session.

export const contrib = {
  'entry.action': 'ছবি, পিন বা খবর যোগ করুন',
  'entry.note': 'কাজটি নিজের চোখে দেখে থাকলে জানান। একজন মডারেটর দেখে অনুমোদন দিলে তবেই সবাই দেখতে পাবে।',
  'page.title': 'এই কাজে তথ্য যোগ করুন',
  'media.heading': 'নাগরিকদের তোলা ছবি',
  'me.title': 'আমার পাতা',
} as const satisfies Record<string, string>;
