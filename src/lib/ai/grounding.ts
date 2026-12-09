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
 * "dozen", "night", "every", "already", "still", "traffic", "safe", "needed").
 */
const TEMPLATE = new Set(
  `a an the this that these those it its they their them there here what which who whose whom where when how
  of in on at by to for from with without within into onto over under up down out off near along across around
  through between among about above below before after until till since during per via beside inside outside
  and or but nor so as than then also both either neither each all any some no not none only just own other another
  whether if because while although though however instead including include includes included such following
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
  clear clears clearing cleared remove removes removing removed trim trims trimming trimmed cut cuts cutting
  dig digs digging dug hire hires hiring hired outsource outsourced outsourcing run runs running service services
  overhaul overhauled overhauling expand expanded expanding establish established establishing set
  new existing old two three four five six seven eight nine ten
  pay pays paying paid payer money fund funds funded funding budget cost costs costing estimate estimated estimates value valued
  amount amounts total sum taka tk lakh crore thousand hundred government state public aid grant grants loan loans own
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
  village villages ward wards thana metro town towns country bangladesh national
  road roads bridge bridges culvert culverts drain drains building buildings school schools college colleges hospital
  room rooms wall walls house houses office market markets mosque temple embankment embankments canal canals pond ponds
  water supply sanitation electricity power line lines tubewell tubewells latrine latrines
  goods items equipment vehicles medicine medicines food relief`.split(/\s+/).filter(Boolean),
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
export function ungroundedWords(line: string, vocabulary: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const w of line.toLowerCase().match(WORD) ?? []) {
    if (w.length <= 2 || TEMPLATE.has(w)) continue;
    const forms = stems(w);
    if (forms.some((f) => vocabulary.has(f))) continue;
    // "improving" → "improv", a start of the sheet's "improvement"
    if (forms.some((f) => f.length >= 5 && [...vocabulary].some((v) => v.length > f.length && v.startsWith(f)))) continue;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}
