// Read aloud (docs/SPEC.md §11): which voice reads, how the text is cut so long text keeps
// playing, and what a work page reads. Pure; the component is src/components/offline/ReadAloud.tsx.

import type { WorkCardData } from '../data/types';
import { daysUntil, formatDate, takaParts } from '../format';
import { isCouncilWorkId, placeName, precisionBadge, stageChipLabel, stageDateLabel, valueKindLabel, type Lang } from '../i18n';

/** What of a SpeechSynthesisVoice the choice needs. */
export interface VoiceLike {
  lang: string;
  name: string;
  default?: boolean;
  localService?: boolean;
}

function normLang(tag: string): string {
  return tag.replace('_', '-').toLowerCase();
}

/**
 * The voice to read in: for Bangla a Bangladeshi voice (bn-BD) first, then another Bangla voice
 * (bn-IN reads the same script, with an Indian accent); for English a Bangladeshi or Indian English
 * voice, then British, then any. Null when the device has no voice for the language — then the
 * button is not shown at all. A voice on the device beats one that needs the network.
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: Lang): V | null {
  const order = lang === 'bn' ? ['bn-bd', 'bn'] : ['en-bd', 'en-in', 'en-gb', 'en'];
  for (const want of order) {
    const matching = voices.filter((v) => {
      const tag = normLang(v.lang);
      return want.includes('-') ? tag === want : tag === want || tag.startsWith(`${want}-`);
    });
    if (matching.length) return matching.find((v) => v.localService) ?? matching.find((v) => v.default) ?? matching[0];
  }
  return null;
}

/**
 * Text cut into pieces a speech engine reads without stopping halfway (Chrome stops an utterance
 * after about 15 seconds): at sentence ends (। . ? !), then at commas, then between words.
 */
export function speechChunks(text: string, max = 180): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[।.?!])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  const push = (piece: string) => {
    const last = out[out.length - 1];
    if (last && last.length + 1 + piece.length <= max) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  };
  for (const sentence of sentences) {
    if (sentence.length <= max) {
      push(sentence);
      continue;
    }
    let rest = sentence;
    while (rest.length > max) {
      const window = rest.slice(0, max);
      const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('، '));
      const at = cut > max / 3 ? cut + 1 : window.lastIndexOf(' ') > 0 ? window.lastIndexOf(' ') : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** Money as it is said: "২.৩ কোটি টাকা", "2.3 crore taka" (the ৳ sign is not read well by every voice). */
export function spokenTaka(taka: string | number | null | undefined, lang: Lang): string | null {
  const parts = takaParts(taka, lang);
  if (!parts) return null;
  const amount = `${parts.negative ? '−' : ''}${parts.value}${parts.unit ? ` ${parts.unit}` : ''}`;
  return lang === 'bn' ? `${amount} টাকা` : `${amount} taka`;
}

/**
 * What the read-aloud button on a work page reads: the headline, the stage, where (and how sure),
 * the money and the date that matters now. The work page may pass more (the story, "what this
 * means"); this is the short version every work has.
 */
export function workSpeechText(work: WorkCardData, lang: Lang, headline: string, now: Date = new Date()): string {
  const stop = lang === 'bn' ? '।' : '.';
  const parts: string[] = [`${headline}${stop}`];
  parts.push(`${lang === 'bn' ? 'অবস্থা' : 'Stage'}: ${stageChipLabel(work.stage, lang, work.planStale)}${stop}`);
  if (work.place) parts.push(`${placeName(work.place, lang)}, ${precisionBadge(work.precision, lang)}${stop}`);
  else parts.push(`${precisionBadge(work.precision, lang)}${stop}`);
  const money = spokenTaka(work.valueTaka, lang);
  if (money) parts.push(`${work.valueKind ? `${valueKindLabel(work.valueKind, lang)}: ` : ''}${money}${stop}`);
  if (work.keyDate) {
    const past = (daysUntil(work.keyDate, now) ?? 0) < 0;
    parts.push(`${stageDateLabel(work.stage, lang, past, { council: isCouncilWorkId(work.recordId) })}: ${formatDate(work.keyDate, lang)}${stop}`);
  }
  return parts.join(' ');
}
