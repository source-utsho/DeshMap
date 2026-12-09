// Sharing a work, place, firm or office (docs/SPEC.md §10): the share button and menu, and the
// words on the share card (/api/card/…). Owner: the share session.

export const share = {
  'button': 'শেয়ার করুন',
  'copied': 'লিংক কপি হয়েছে।',
  'failed': 'লিংক কপি করা যায়নি।',

  'menu.label': 'যেভাবে শেয়ার করবেন',
  'menu.whatsapp': 'হোয়াটসঅ্যাপে পাঠান',
  'menu.facebook': 'ফেসবুকে শেয়ার করুন',
  'menu.copy': 'লিংক কপি করুন',
  'menu.image': 'শেয়ারের ছবি দেখুন',
  'menu.close': 'বন্ধ করুন',
  'text': '{title} — দেশম্যাপে দেখুন',

  'card.place.fyValue': '{fy} অর্থবছরের কাজের মূল্য',
  'card.place.worksFy': '{fy} অর্থবছরে {n}টি কাজ',
  'card.place.open': 'এখন খোলা টেন্ডার {n}টি',
  'card.place.allTime': 'সব মিলিয়ে {n}টি কাজ',
  'card.firm.label': 'ঠিকাদারি প্রতিষ্ঠান',
  'card.firm.figure': 'মোট চুক্তিমূল্য',
  'card.firm.contracts': '{n}টি চুক্তি',
  'card.firm.years': '{from} থেকে {to} সালে সই',
  'card.firm.year': '{year} সালে সই',
  'card.office.label': 'সরকারি অফিস',
  'card.office.figure': 'যা কিনছে তার মোট মূল্য',
  'card.office.works': '{n}টি কাজ',
} as const satisfies Record<string, string>;
