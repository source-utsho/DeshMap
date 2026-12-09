import { describe, expect, it } from 'vitest';
import { splitWords } from './query';
import { displaySpelling, firmNameKey, resolveSpans, wordAlts, workTerms } from './terms';
import { toTsQuery } from './tsquery';

describe('resolveSpans', () => {
  it('keeps the longest runs that do not overlap', () => {
    const rows = [
      { start: 0, len: 1 },
      { start: 0, len: 2 },
      { start: 1, len: 1 },
      { start: 2, len: 1 },
      { start: 0, len: 2 },
    ];
    expect(resolveSpans(rows)).toEqual([
      { start: 0, len: 2 },
      { start: 2, len: 1 },
    ]);
  });
});

describe('wordAlts', () => {
  it('sends a word in every form the index may hold it', () => {
    const [w] = splitWords('কাপাসি\u09DFা', false);
    expect(wordAlts(w).map((a) => a.lexeme)).toEqual(['কাপাসি\u09AF\u09BCা', 'কাপাসি\u09DFা']);
    expect(wordAlts(w).every((a) => a.prefix)).toBe(true);
    const [n] = splitWords('২০২৫', false);
    expect(wordAlts(n).map((a) => a.lexeme).sort()).toEqual(['2025', '২০২৫']);
    const [latin] = splitWords('Road', false);
    expect(wordAlts(latin)).toEqual([{ lexeme: 'road', prefix: false }]);
  });
});

describe('workTerms', () => {
  it('widens a place word to all its spellings and a type word to the data’s words', () => {
    const words = splitWords('comilla rasta', false);
    const { terms, meanings, marks } = workTerms(words, [{ start: 0, len: 1, places: [{ spellings: ['comilla', 'Cumilla', 'কুমিল্লা', 'Comilla Sadar'] }] }]);
    expect(meanings).toEqual([{ place: true }, { type: 'road' }]);
    expect(toTsQuery([terms[0]])).toBe("('comilla' | 'cumilla' | 'কুমিল্লা')");
    // The data's words for roads, the nukta word in both of its encodings.
    expect(terms[1].alts.map((a) => a.lexeme)).toEqual(['rasta', 'road', 'roads', 'স\u09A1\u09BCকের', 'স\u09DCকের', 'রাস্তা', 'রাস্তার']);
    expect(marks).toEqual(expect.arrayContaining(['comilla', 'Cumilla', 'কুমিল্লা', 'rasta', 'road']));
  });

  it('does not match tier or stage words as text', () => {
    const { terms, meanings } = workTerms(splitWords('kapasia upazila tender', false), []);
    expect(meanings.slice(1)).toEqual([{ tier: 'upazila' }, { stage: 'tender_open' }]);
    expect(toTsQuery(terms)).toBe("'kapasia'");
  });

  it('waits for a word only just begun after other words', () => {
    expect(toTsQuery(workTerms(splitWords('kapasia r', true), []).terms)).toBe("'kapasia'");
    expect(toTsQuery(workTerms(splitWords('kapasia ro', true), []).terms)).toBe("'kapasia'");
    expect(toTsQuery(workTerms(splitWords('kapasia roa', true), []).terms)?.startsWith("'kapasia' & ('roa':* | 'road' | 'roads' | ")).toBe(true);
  });

  it('keeps the words of a place named in two words as they are', () => {
    const { terms } = workTerms(splitWords("cox's bazar road", false), [{ start: 0, len: 2, places: [{ spellings: ['coxsbazar'] }] }]);
    expect(toTsQuery(terms)?.startsWith("'cox' & 'bazar' & ")).toBe(true);
  });
});

describe('firmNameKey and displaySpelling', () => {
  it('reads a firm name the way the firm key is written', () => {
    expect(firmNameKey('M/S. Rahman Enterprise')).toBe('rahman enterprise');
    expect(firmNameKey('m/s rahman')).toBe('rahman');
    expect(firmNameKey('Messrs Babor & Associates')).toBe('babor associates');
    expect(firmNameKey('Muhammad Aminul Haque (Pvt.) Ltd.')).toBe('muhammad aminul haque pvt ltd');
  });

  it('shows lower-case spellings with capitals', () => {
    expect(displaySpelling('comilla')).toBe('Comilla');
    expect(displaySpelling('comilla South')).toBe('Comilla South');
    expect(displaySpelling("cox's bazar")).toBe("Cox's Bazar");
    expect(displaySpelling('কুমিল্লা')).toBe('কুমিল্লা');
    expect(displaySpelling('DNCC')).toBe('DNCC');
  });
});
