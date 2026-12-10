// Every word of an English line must be the fact sheet's own or one of the plain words the lines
// are written with (review round 4, 10 Dec 2026). The claim families in ./validate.ts are word
// lists of what may not be said, and new wordings kept getting through ("Guards already use the
// new room every night", "Cracks appeared in the bridge", "is used by thousands daily"): this
// turns it round for English, where the sheet is written in the same language, and allows only
// what may be said. A line that needs a word outside both is refused, and the worker asks again.
//
// Bangla lines translate the sheet's English title, so their words cannot be looked up in the
// sheet; they keep the families (and the English line beside each, saying the same thing, is
// checked here).

/**
 * The words the three lines are written with (docs/AI.md: what and where, who pays and how much,
 * what stage and when), beyond the sheet's own words: grammar, the plain verbs of building,
 * buying and mending, and the words of each stage's line. Not here, on purpose: words of
 * condition, use, progress, size, time of day, frequency or feeling ("crack", "use", "half",
 * "dozen", "night", "every", "already", "still", "traffic", "safe", "needed"); and (review round 5)
 * what stands near a work or what it is in ("mosque", "market", "pond", "village", "town"), its age
 * ("old", "existing"), taking things away ("removed", "cleared"), reasons ("because") and loans.
 * A work about a mosque or a pond has the word in its sheet.
 */
const TEMPLATE = new Set(
  `a an the this that these those it its they their them there here what which who whose whom where when how
  of in on at by to for from with without within into onto over under up down out off near along across around
  through between among about above below before after until till since during per via beside inside outside
  and or but nor so as than then also both either neither each all any some no not none only just own other another
  whether if while although though however instead including include includes included such following
  is are was were be been being am has have had having do does did done will would shall should can could may might must
  one first second third last next more most less least many much few several same such
  i we you he she his her our your my me us him
  work works worked working job jobs project projects scheme schemes package packages lot lots part parts piece pieces
  stretch stretches section sections side sides end ends length site sites spot place places area areas
  build builds building built rebuild rebuilds rebuilding rebuilt make makes making made put puts putting set sets setting
  construct constructs constructing constructed construction repair repairs repairing repaired mend mended fix fixed
  improve improves improving improved improvement upgrade upgraded upgrading renovate renovated renovating renovation
  maintain maintains maintaining maintained maintenance replace replaced replacing replacement widen widened widening
  raise raised raising extend extended extending extension protect protecting protection install installs installing installed
  supply supplies supplying supplied provide provides providing provided provision deliver delivered delivering delivery
  buy buys buying bought purchase purchases purchasing purchased procure procuring procured procurement
  trim trims trimming trimmed cut cuts cutting
  dig digs digging dug hire hires hiring hired outsource outsourced outsourcing run runs running service services
  overhaul overhauled overhauling expand expanded expanding establish established establishing set
  new two three four five six seven eight nine ten
  pay pays paying paid payer money fund funds funded funding budget cost costs costing estimate estimated estimates value valued
  amount amounts total sum taka tk lakh crore thousand hundred government state public aid grant grants own
  office offices department ministry division authority engineer engineers organisation organization agency
  buyer buyers buying contract contracts contracted contractor contractors supplier suppliers provider providers firm firms company
  tender tenders tendered tendering bid bids offer offers notice notices
  chosen choose chooses selected select award awarded sign signed signing given give gives
  open opens opened close closes closed closing submit submits submitted submission
  start starts starting started begin begins began finish finishes finishing finished complete completes completed completion
  due planned plan plans expected expect scheduled date dates day time noon am pm morning afternoon evening
  yet published publish known unknown says say said shows show record records status stage official officially
  cancel cancelled canceled cancellation terminated
  somewhere exact exactly located location named name names stated states state
  union unions upazila upazilas district districts division divisions city cities corporation municipality pourashava
  ward wards thana metro country bangladesh national
  road roads bridge bridges culvert culverts drain drains building buildings school schools college colleges hospital
  office embankment embankments
  water supply sanitation electricity power line lines tubewell tubewells latrine latrines
  goods items equipment vehicles medicine medicines food relief`.split(/\s+/).filter(Boolean),
);

// Review round 6 (10 Dec 2026): the general template still let line 2 and 3 say what the sheet
// does not ("… more than the budget", "paying … in two parts", "the contract will be signed the
// next day", "will be opened at 2:00 pm the same day", "is due … but is expected to finish before
// that"): each line has a job, and these are the words of that job. Line 2 is the payer, the way
// of paying and the amount; line 3 is who does it (or that no one is chosen yet) and the stage's
// dates. Words of the sheet that belong to the line come on top (the buyer and money for line 2;
// the firm, the dates' labels and the work itself for line 3: "the service is planned to start on
// 1 April 2027" needs a planned start in the sheet).

/** Line 2: who pays, how, and how much. */
export const TEMPLATE_LINE2 = new Set(
  `a an the this that it its their of in on at by to for from with and or as
  is are was were be been being has have had will would
  pay pays paying paid payer money fund funds funded funding own cost costs estimated estimate value valued amount
  about tk taka lakh crore thousand not published known yet given stated shown
  under through project projects programme program scheme part
  government public aid grant grants foreign development partner partners
  organisation organization work works job contract contracts value allocation allocated
  supply service services goods purchase buy buys buying bought`.split(/\s+/).filter(Boolean),
);

/** Line 3: who does it, or that no one is chosen yet, and by when. */
export const TEMPLATE_LINE3 = new Set(
  `a an the this that it its their of in on at by to for from with and or as which
  is are was were be been being has have had will would can could may must shall should
  no one not yet none nobody chosen selected given published known stated shown
  tender tenders submitted submit sent until till closes closing close after whether
  contractor contractors supplier suppliers provider providers consultant consultants firm firms company
  do does did doing done work works job supply supplies supplied delivery deliver delivered service services
  goods items parts things equipment run running
  planned plan finish finished completion complete completed date dates due by
  am pm noon`.split(/\s+/).filter(Boolean),
);

const WORD = /[a-z]+/g;

function stems(w: string): string[] {
  const out = [w];
  if (w.endsWith('ies')) out.push(`${w.slice(0, -3)}y`);
  for (const end of ['es', 's', 'ed', 'd', 'ing', 'ers', 'er', 'ly']) {
    if (w.length - end.length < 3 || !w.endsWith(end)) continue;
    const stem = w.slice(0, -end.length);
    out.push(stem);
    // "bedded" → "bed", "trimming" → "trim"
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) out.push(stem.slice(0, -1));
  }
  return out;
}

/**
 * Plain words for some of the sheet's own (the stored texts say "staff" for the title's
 * "manpower", "grounds" for "premises"): a word on the left in the sheet allows those on the right.
 */
const PLAIN_FOR: Record<string, string[]> = {
  manpower: ['staff', 'workers'],
  outsourcing: ['outsourced', 'outside'],
  premises: ['grounds', 'compound', 'campus'],
  obstructing: ['blocking', 'block', 'blocks'],
  obstruct: ['blocking', 'block', 'blocks'],
  procurement: ['buy', 'buying', 'bought'],
  installation: ['installed', 'install', 'fitted'],
  removal: ['clearing', 'cleared', 'clear'],
  // the titles' short forms
  rd: ['road'],
  rasta: ['road'],
  bhaban: ['building'],
  bhabon: ['building'],
};

/** The words of the sheet, lower case, with their stems and the plain words for them. */
export function sheetVocabulary(sheetText: string): Set<string> {
  const out = new Set<string>();
  for (const w of sheetText.toLowerCase().match(WORD) ?? []) {
    for (const s of stems(w)) out.add(s);
    for (const plain of PLAIN_FOR[w] ?? []) for (const s of stems(plain)) out.add(s);
  }
  return out;
}

/**
 * The words of an English line that are neither the sheet's (as written, or another form of one:
 * "culverts" for "culvert", "improving" for "improvement") nor the template's. Words of one or two
 * letters pass (articles, "of", "is"); numbers, dates, money and names are checked elsewhere.
 */
export function ungroundedWords(line: string, vocabulary: ReadonlySet<string>, template: ReadonlySet<string> = TEMPLATE): string[] {
  const out: string[] = [];
  for (const w of line.toLowerCase().match(WORD) ?? []) {
    if (w.length <= 2 || template.has(w)) continue;
    const forms = stems(w);
    if (forms.some((f) => vocabulary.has(f))) continue;
    // "improving" → "improv", a start of the sheet's "improvement"
    if (forms.some((f) => f.length >= 5 && [...vocabulary].some((v) => v.length > f.length && v.startsWith(f)))) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/* ───────────────────────── Bangla: the money line and the stage line ───────────────────────── */

// Review round 5 (10 Dec 2026): Bangla lines translate the sheet's English title, so the line
// about what is done cannot be looked up word by word. The other two lines are made of the sheet's
// own Bangla (organisation, funding, labels, dates, stage) and a few words of their own: who pays
// and how much, and who does it by when. Every Bangla word of those two lines must be one of them,
// so "বিশ্বব্যাংকের ঋণে", "পুরো টাকা দিয়েছে …" or a stage the template does not say cannot be written
// there. The words below are those of the 819 stored texts' second and third lines (all of them
// read: ordinary words of paying and of each stage) and the prompt's lines for the other stages.

const TEMPLATE_BN = new Set(
  `টাকা টাকায় দিচ্ছে দিয়েছে দেবে দিত দিচ্ছেন দিয়েছেন দেওয়া দেয়া দিয়ে দিতে প্রায় আনুমানিক খরচ অঙ্ক মূল্য বরাদ্দ মোট
  চুক্তি চুক্তিমূল্য প্রকাশিত হয়নি হয়েছে হয় হলো হল হবে ছিল আছে নেই থেকে এর আর ও এবং বা কিংবা তবে এই এ সেই তা যা যে
  আসবে আসছে এসেছে আওতায় অধীনে উন্নয়ন সহযোগী কাজ কাজের কাজটি প্রকল্প কেনাকাটা কেনা কেনার
  প্রতিষ্ঠান বিশ্ববিদ্যালয় কর্তৃপক্ষ বোর্ড অফিস দপ্তর অধিদপ্তর মন্ত্রণালয় বিভাগ কার্যালয় পরিষদ কর্পোরেশন সিটি
  রাজস্ব বাজেট অনুদান নিজের নিজস্ব তহবিল সরকারি সরকারের ধরা
  এখনো এখনও ঠিক জমা যাবে পর্যন্ত নাগাদ কথা সরবরাহকারী ঠিকাদার সরবরাহ তারিখ তারিখে হওয়ার শেষ শেষের পরিকল্পিত
  পরিকল্পনা লেখা কে করবে করবেন করছে করছেন করেছে করেছেন করা হিসেবে হিসাবে পরামর্শক সেবাদাতা সেবা মেরামতকারী
  চলার পরিবহন তথ্য তথ্যে শুরু টেন্ডার দরপত্র বন্ধ জানা যায়নি কি না সই বাতিল সবচেয়ে বড় পেয়েছে মধ্যে
  পেরিয়ে গেছে দেখানো দেখায় বলে সময় দিন তালিকা বাস্তবায়নাধীন কোনো কোন একটি টি দুপুর সকাল বিকাল সন্ধ্যা রাত বেলা র য় তে কে এ`
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.normalize('NFC')),
);

// Endings a Bangla word takes in a sentence: কাজটির, অধিদপ্তরের, টাকায়, ঠিকাদারকে, তারিখে.
const BN_WORD_ENDINGS = ['টির', 'টিতে', 'টিকে', 'টি', 'টা', 'গুলো', 'গুলোর', 'দের', 'ের', 'এর', 'র', 'য়', 'তে', 'কে', 'ে', 'এ', 'ও', 'ই'].map((e) => e.normalize('NFC'));

function bnForms(word: string): string[] {
  const out = [word];
  for (let i = 0; i < out.length && out.length < 12; i++) {
    for (const e of BN_WORD_ENDINGS) if (out[i].endsWith(e) && out[i].length > e.length + 1) out.push(out[i].slice(0, -e.length));
  }
  return out;
}

const bnWordsOf = (text: string) =>
  text
    .normalize('NFC')
    .split(/[^ঀ-৿‌‍]+/u)
    .map((w) => w.replace(/[‌‍]/g, ''))
    // digits and counts ("২টি") are checked as numbers
    .filter((w) => w && !/^[০-৯]+(?:টি|টা|জন)?$/u.test(w));

/** The Bangla words of the sheet (and of any place names given), with their forms without endings. */
export function sheetVocabularyBn(sheetText: string, placeNames: Iterable<string> = []): Set<string> {
  const out = new Set<string>();
  for (const w of [...bnWordsOf(sheetText), ...[...placeNames].flatMap(bnWordsOf)]) for (const f of bnForms(w)) out.add(f);
  return out;
}

/** The Bangla words of a money or stage line that are neither the sheet's nor the template's. */
export function ungroundedWordsBn(line: string, vocabulary: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const w of bnWordsOf(line)) {
    if (bnForms(w).some((f) => TEMPLATE_BN.has(f) || vocabulary.has(f))) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}
