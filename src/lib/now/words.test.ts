import { describe, expect, it } from 'vitest';
import { t } from '@/lib/i18n/messages';
import { now as bn } from '@/lib/i18n/messages/bn/now';
import { now as en } from '@/lib/i18n/messages/en/now';

// The words of the feed that are part of a rule (SPEC §5, A2, A6, A12): exact in both languages,
// and neutral everywhere — nothing in the `now` namespace says late, delayed, failed or abandoned.

const strings = (messages: Record<string, unknown>): string[] =>
  Object.values(messages).flatMap((m) => (typeof m === 'string' ? [m] : Object.values(m as Record<string, string>)));

describe('the feed’s words', () => {
  it('end date passed: the planned end date, and that the record does not show the work as finished', () => {
    expect(t('bn', 'now.say.due', { date: '১ ডিসেম্বর ২০২৬' })).toBe('চুক্তিতে কাজ শেষ হওয়ার তারিখ ছিল ১ ডিসেম্বর ২০২৬। নথিতে কাজ শেষ হওয়ার খবর নেই।');
    expect(t('en', 'now.say.due', { date: '1 December 2026' })).toBe('The contract’s end date was 1 December 2026. The record does not show the work as finished.');
  });

  it('the thin-feed line', () => {
    expect(t('bn', 'now.thin')).toBe('এই এলাকায় গত ৩০ দিনে নথিতে নতুন কিছু কম।');
    expect(t('en', 'now.thin')).toBe('The record has little that is new here in the last 30 days.');
  });

  it('the rail, the two views, the mark, the chip and Older', () => {
    const pairs: [Parameters<typeof t>[1], string, string][] = [
      ['now.rail', 'ফিড', 'Feed'],
      ['now.tab.now', 'এখন', 'Now'],
      ['now.tab.all', 'সব কাজ', 'All works'],
      ['now.mark', 'আপনি অনুসরণ করেন', 'You follow'],
      ['now.following.chip', 'অনুসরণ', 'Following'],
      ['now.older', 'আরও পুরোনো', 'Older'],
      ['now.following.pages', 'অনুসরণ করার পাতা', 'Pages to follow'],
    ];
    for (const [key, b, e] of pairs) {
      expect(t('bn', key as never), key).toBe(b);
      expect(t('en', key as never), key).toBe(e);
    }
  });

  it('never says late, delayed, failed or abandoned, in either language', () => {
    const english = /\b(late|later|lateness|delay\w*|fail\w*|abandon\w*|overdue|behind schedule|stalled)\b/i;
    const bangla = /দেরি|দেরী|বিলম্ব|ব্যর্থ|পরিত্যক্ত|ফেলে রাখা|থমকে|আটকে/;
    for (const s of strings(en)) expect(s, s).not.toMatch(english);
    for (const s of strings(bn)) expect(s, s).not.toMatch(bangla);
    for (const s of strings(bn)) expect(s, s).not.toMatch(english);
  });

  it('every Bangla key has its English', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(bn).sort());
  });
});
