import { describe, expect, it } from 'vitest';
import { highlight, highlightTerms } from './highlight';

/** The text with marks shown as [..]. */
const show = (text: string, words: string[]) =>
  highlight(text, words)
    .map((s) => (s.hit ? `[${s.text}]` : s.text))
    .join('');

describe('highlight', () => {
  it('marks words at their start, ignoring case', () => {
    expect(show('Improvement of Kapasia Road', ['kapasia', 'road'])).toBe('Improvement of [Kapasia] [Road]');
    expect(show('Improvement of Kapasia Road', ['kap'])).toBe('Improvement of [Kap]asia Road');
    // Never inside a word.
    expect(show('Improvement of Kapasia Road', ['asia'])).toBe('Improvement of Kapasia Road');
  });

  it('marks after the separators of package numbers', () => {
    expect(show('LGED/KAP/W-12', ['kap'])).toBe('LGED/[KAP]/W-12');
  });

  it('marks Bangla whichever way য় is encoded, on either side', () => {
    const one = 'কাপাসি\u09DFা উপজেলা';
    const two = 'কাপাসি\u09AF\u09BCা উপজেলা';
    expect(show(one, ['কাপাসিয়া'])).toBe('[কাপাসি\u09DFা] উপজেলা');
    expect(show(two, ['কাপাসি\u09DFা'])).toBe('[কাপাসি\u09AF\u09BCা] উপজেলা');
    // A word typed without its nukta still takes the whole letter, and the vowel sign after it.
    expect(show(one, ['কাপাসিয'])).toBe('[কাপাসি\u09DFা] উপজেলা');
  });

  it('never ends a mark inside a letter cluster', () => {
    // The vowel sign stays with its consonant.
    expect(show('সড়কের কাজ', ['সড়ক'])).toBe('[সড়কে]র কাজ');
    // A hasanta joins the next consonant: রাস্তা is marked through the conjunct.
    expect(show('রাস্তার কাজ', ['রাস'])).toBe('[রাস্তা]র কাজ');
  });

  it('prefers the longer of two matching words', () => {
    expect(highlightTerms(['kap', 'kapasia'])).toEqual(['kapasia', 'kap']);
    expect(show('Kapasia', ['kap', 'kapasia'])).toBe('[Kapasia]');
  });

  it('leaves text without matches whole, and empty text empty', () => {
    expect(highlight('Gazipur', ['road'])).toEqual([{ text: 'Gazipur', hit: false }]);
    expect(highlight('', ['road'])).toEqual([]);
    expect(highlight('Gazipur', [])).toEqual([{ text: 'Gazipur', hit: false }]);
  });
});
