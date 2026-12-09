import { describe, expect, it } from 'vitest';
import { asciiDigits, banglaDigits, banglaLetterCount, banglaVariants, cleanText, composeNukta, fold, foldWithMap, hasBangla, hasLatin } from './normalize';

const YA_ONE = '\u09DF';
const YA_TWO = '\u09AF\u09BC';

describe('cleanText', () => {
  it('drops invisible characters, collapses spaces and composes', () => {
    expect(cleanText('  কাপা\u200Dসিয়া \u200C  রাস্তা\n')).toBe(`কাপাসি${YA_TWO}া রাস্তা`);
    expect(cleanText('Kap\u00ADasia')).toBe('Kapasia');
  });
});

describe('banglaVariants', () => {
  it('gives both encodings of a nukta letter, NFC first', () => {
    expect(banglaVariants(`কাপাসি${YA_ONE}া`)).toEqual([`কাপাসি${YA_TWO}া`, `কাপাসি${YA_ONE}া`]);
    expect(banglaVariants(`কাপাসি${YA_TWO}া`)).toEqual([`কাপাসি${YA_TWO}া`, `কাপাসি${YA_ONE}া`]);
    expect(banglaVariants('সড়ক')).toHaveLength(2);
  });

  it('gives one form for words without one, and drops joiners', () => {
    expect(banglaVariants('রাস্তা')).toEqual(['রাস্তা']);
    expect(banglaVariants('road')).toEqual(['road']);
    expect(banglaVariants('র\u200D্যাব')).toEqual(['র্যাব']);
  });

  it('composeNukta writes every nukta letter as one code point', () => {
    expect(composeNukta('ড়ঢ়য়')).toBe('ড়ঢ়য়');
  });
});

describe('fold', () => {
  it('makes every encoding of a Bangla word equal', () => {
    expect(fold(`কাপাসি${YA_ONE}া`)).toBe(fold(`কাপাসি${YA_TWO}া`));
    // ো as one code point and as ে + া
    expect(fold('\u09AC\u09CB\u09B0\u09CD\u09A1')).toBe(fold('\u09AC\u09C7\u09BE\u09B0\u09CD\u09A1'));
    expect(fold('কাপা\u200Dসিয়া')).toBe(fold('কাপাসিয়া'));
  });

  it('lowers case, drops accents and reads Bangla digits as ASCII', () => {
    expect(fold('KAPASIA')).toBe('kapasia');
    expect(fold('Sylhét')).toBe('sylhet');
    expect(fold('১০৪৮৫৭৬')).toBe('1048576');
  });

  it('says where each folded character came from', () => {
    const { folded, from } = foldWithMap(`ক${YA_ONE}খ`);
    expect(folded).toBe(`ক${YA_TWO}খ`);
    expect(from).toEqual([0, 1, 1, 2]);
  });
});

describe('scripts and digits', () => {
  it('tells scripts apart and counts Bangla letters, not signs', () => {
    expect(hasBangla('road কাজ')).toBe(true);
    expect(hasLatin('রাস্তা')).toBe(false);
    expect(banglaLetterCount('কা')).toBe(1);
    expect(banglaLetterCount('রাস্তা')).toBe(3);
    expect(banglaLetterCount('ও')).toBe(1);
  });

  it('converts digits both ways', () => {
    expect(asciiDigits('টেন্ডার ১২৩')).toBe('টেন্ডার 123');
    expect(banglaDigits('2026-27')).toBe('২০২৬-২৭');
  });
});
