// The letter a visitor sends the office themselves (docs/SPEC.md §3 "The letter"): a question or
// complaint, or an information request laid out like form "Ka" of the Right to Information Rules,
// 2009. Pure and isomorphic: the server reads the facts, the phone writes the letter with the
// name and address typed into it, which never leave the phone.
//
// The facts come from letter-facts.ts (server). A fact the records do not give is a dotted line to fill in by hand, never a guess:
// no officer's name (the designated officers' list, `rti_authorities`, is never exported).

import { dhakaParts, formatDate, formatNumber, formatTaka } from '@/lib/format';
import { valueKindLabel, type Lang, type Translator, type ValueKind } from '@/lib/i18n';
import { shareUrl } from '@/components/share/links';

export const LETTER_KINDS = ['enquiry', 'rti'] as const;
export type LetterKind = (typeof LETTER_KINDS)[number];

/** Form "Ka" item 3 lists printed, photocopy, written, e-mail, fax, CD; the four a person asks for today. */
export const DELIVERY_WAYS = ['photocopy', 'printed', 'email', 'written'] as const;
export type DeliveryWay = (typeof DELIVERY_WAYS)[number];

export const LETTER_DATES = ['published', 'closes', 'signed', 'completion'] as const;
export type LetterDateKey = (typeof LETTER_DATES)[number];

/** A fact the records do not give, or a line the visitor fills in by hand. */
export const BLANK = '..............................';

export type LetterValue = { kind: ValueKind | null; taka: number } | { kind: 'contract'; amount: number; currency: string };

export interface LetterFacts {
  recordId: string;
  /** The official title as published (the office knows its work by it). */
  title: string | null;
  /** The office as its own page names it, in the page's language. */
  office: string | null;
  officeAddress: string | null;
  /** The official's published post (never the name): whom the question is addressed to. */
  post: string | null;
  tenderId: string | null;
  contractNo: string | null;
  packageNo: string | null;
  value: LetterValue | null;
  dates: { key: LetterDateKey; date: string }[];
  /** A contract was signed: the information request asks for its papers and payments. */
  hasContract: boolean;
}

/** What the visitor types on the phone. Never sent anywhere. */
export interface LetterEntries {
  name: string;
  address: string;
  /** Their own question (enquiry) or any further information wanted (information request). */
  more: string;
  way: DeliveryWay;
}

export interface ComposeInput {
  kind: LetterKind;
  facts: LetterFacts;
  entries: LetterEntries;
  /** Today, ISO; the letter's date. */
  today: string;
  /** The site's origin, for the link to the work page ('' gives the path alone). */
  origin: string;
  lang: Lang;
  t: Translator;
}

const INDENT = '    ';

/** "Label: value", a missing value as a dotted line, a value of several lines indented under it. */
export function labelled(label: string, value: string | null | undefined, indent = ''): string {
  const lines = (value ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return `${indent}${label}: ${BLANK}`;
  return [`${indent}${label}: ${lines[0]}`, ...lines.slice(1).map((l) => `${indent}${INDENT}${l}`)].join('\n');
}

function valueText(value: LetterValue | null, lang: Lang, t: Translator): string | null {
  if (!value) return null;
  if ('taka' in value) {
    const amount = formatTaka(value.taka, lang);
    return value.kind ? `${amount} (${valueKindLabel(value.kind, lang)})` : amount;
  }
  const amount = formatNumber(value.amount, lang, { maxDecimals: 2 });
  return `${value.currency === 'USD' ? t('work.money.usd', { amount }) : t('work.money.foreign', { amount, currency: value.currency })} (${valueKindLabel('contract', lang)})`;
}

/** The work, line by line: what the office needs to find it. */
function workLines(facts: LetterFacts, origin: string, lang: Lang, t: Translator, indent: string): string[] {
  const lines = [
    labelled(t('work.letter.text.work'), facts.title, indent),
    labelled(t('work.letter.text.tenderId'), facts.tenderId, indent),
    labelled(t('work.letter.text.contractNo'), facts.contractNo, indent),
  ];
  if (facts.packageNo) lines.push(labelled(t('work.letter.text.packageNo'), facts.packageNo, indent));
  lines.push(labelled(t('work.letter.text.value'), valueText(facts.value, lang, t), indent));
  for (const d of facts.dates) lines.push(labelled(t(`work.letter.text.date.${d.key}`), formatDate(d.date, lang), indent));
  lines.push(labelled(t('work.letter.text.link'), shareUrl(origin, '', 'work', facts.recordId, lang), indent));
  return lines;
}

function officeLines(facts: LetterFacts): string[] {
  return [facts.office ?? BLANK, ...(facts.officeAddress ?? BLANK).split(/\r?\n/).map((l) => l.trim()).filter(Boolean)];
}

function enquiry({ facts, entries, today, origin, lang, t }: ComposeInput): string {
  const question = entries.more.trim();
  return [
    t('work.letter.text.date', { date: formatDate(today, lang) }),
    '',
    t('work.letter.text.to'),
    facts.post ?? t('work.letter.text.head'),
    ...officeLines(facts),
    '',
    t('work.letter.text.subject', { title: facts.title ?? BLANK }),
    '',
    t('work.letter.text.salutation'),
    t('work.letter.text.opening'),
    '',
    ...workLines(facts, origin, lang, t, INDENT),
    '',
    t('work.letter.text.questionHead'),
    ...(question ? question.split(/\r?\n/).map((l) => l.trimEnd()) : [BLANK, BLANK]),
    '',
    t('work.letter.text.ask'),
    '',
    t('work.letter.text.closing'),
    '',
    labelled(t('work.letter.text.signature'), null),
    labelled(t('work.letter.text.name'), entries.name),
    labelled(t('work.letter.text.address'), entries.address),
  ].join('\n');
}

/** What an information request asks for: a contract's papers and payments, else the estimate and the timetable. */
export function wantedItems(facts: Pick<LetterFacts, 'hasContract'>): ('contract' | 'payments' | 'inspection' | 'schedule' | 'estimate' | 'plan')[] {
  return facts.hasContract ? ['contract', 'payments', 'inspection', 'schedule'] : ['estimate', 'plan'];
}

function rti({ facts, entries, today, origin, lang, t }: ComposeInput): string {
  const more = entries.more.trim();
  const wanted = wantedItems(facts).map((key, i) => `${INDENT}(${formatNumber(i + 1, lang)}) ${t(`work.letter.rti.want.${key}`)}`);
  if (more) wanted.push(labelled(t('work.letter.rti.more'), more, INDENT));
  const receiver = [entries.name.trim(), entries.address.trim()].filter(Boolean).join('\n');
  const authority = [facts.office, facts.officeAddress].filter(Boolean).join('\n');
  return [
    t('work.letter.rti.form'),
    t('work.letter.rti.title'),
    t('work.letter.rti.rule'),
    '',
    t('work.letter.text.to'),
    `${BLANK} ${t('work.letter.rti.toName')}`,
    t('work.letter.rti.officer'),
    ...officeLines(facts),
    '',
    labelled(t('work.letter.rti.name'), entries.name),
    labelled(t('work.letter.rti.father'), null, INDENT),
    labelled(t('work.letter.rti.mother'), null, INDENT),
    labelled(t('work.letter.rti.present'), entries.address, INDENT),
    labelled(t('work.letter.rti.permanent'), null, INDENT),
    labelled(t('work.letter.rti.contact'), null, INDENT),
    labelled(t('work.letter.rti.occupation'), null, INDENT),
    `${t('work.letter.rti.what')}: ${t('work.letter.rti.whatIntro')}`,
    ...workLines(facts, origin, lang, t, INDENT),
    '',
    ...wanted,
    '',
    labelled(t('work.letter.rti.way'), t(`work.letter.way.${entries.way}`)),
    labelled(t('work.letter.rti.receiver'), receiver),
    labelled(t('work.letter.rti.helper'), null),
    labelled(t('work.letter.rti.authority'), authority),
    labelled(t('work.letter.rti.date'), formatDate(today, lang)),
    '',
    labelled(t('work.letter.rti.signature'), null),
    '',
    t('work.letter.rti.fee'),
  ].join('\n');
}

/** The whole letter as plain text: what is shown, copied, printed and downloaded. */
export function composeLetter(input: ComposeInput): string {
  return input.kind === 'rti' ? rti(input) : enquiry(input);
}

/** "deshmap-rti-C-520801.txt": ASCII, so every phone saves it under that name. */
export function letterFileName(kind: LetterKind, recordId: string): string {
  return `deshmap-${kind}-${recordId.replace(/[^A-Za-z0-9-]+/g, '_')}.txt`;
}

/** Today's date in Dhaka, "2026-12-20": the letter is dated the day it is written, not the day the page was. */
export function dhakaToday(now: Date): string {
  const p = dhakaParts(now)!;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}
