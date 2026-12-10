import { describe, expect, it } from 'vitest';
import { exactTarget, MAX_QUERY_LENGTH, MAX_WORDS, parseQuery, queryKey, splitWords } from './query';

const texts = (q: string, partial = true) => splitWords(q, partial).map((w) => w.text);

describe('splitWords', () => {
  it('splits on spaces and punctuation, keeping package numbers whole', () => {
    expect(texts('Kapasia, road (Gazipur)')).toEqual(['Kapasia', 'road', 'Gazipur']);
    expect(texts('LGED/KAP/2025-26/W-12 work')).toEqual(['LGED/KAP/2025-26/W-12', 'work']);
    expect(texts('রাস্তা। সেতু')).toEqual(['রাস্তা', 'সেতু']);
    expect(texts('"kapasia" & \'road\'')).toEqual(['kapasia', 'road']);
  });

  it('drops words that cannot narrow anything: one Latin letter, one Bangla letter with its signs', () => {
    expect(texts('a road')).toEqual(['road']);
    expect(texts('ও রাস্তা')).toEqual(['রাস্তা']);
    expect(texts('কা')).toEqual([]);
    expect(texts('কাপা')).toEqual(['কাপা']);
    expect(texts('- / .')).toEqual([]);
  });

  it('marks the word being typed, and every Bangla word, as a prefix', () => {
    const words = splitWords('kapasia ro', true);
    expect(words.map((w) => w.prefix)).toEqual([false, true]);
    // A trailing space: nothing is being typed.
    expect(splitWords('kapasia ro ', true).map((w) => w.prefix)).toEqual([false, false]);
    // Bangla takes endings (রাস্তা → রাস্তার), so its words always match as prefixes.
    expect(splitWords('রাস্তা road', false).map((w) => w.prefix)).toEqual([true, false]);
    expect(splitWords('kapasia road', false).map((w) => w.prefix)).toEqual([false, false]);
  });

  it('reads the script of each word', () => {
    expect(splitWords('road রাস্তা 2025 abক', false).map((w) => w.script)).toEqual(['latin', 'bn', 'number', 'mixed']);
  });

  it('keeps at most MAX_WORDS words', () => {
    expect(splitWords('one two three four five six seven eight', false)).toHaveLength(MAX_WORDS);
  });
});

describe('exactTarget', () => {
  it('reads record ids as typed', () => {
    expect(exactTarget('T-1048576')).toEqual({ kind: 'record', recordId: 'T-1048576', go: true });
    expect(exactTarget('t 1048576')).toEqual({ kind: 'record', recordId: 'T-1048576', go: true });
    expect(exactTarget('c780688')).toEqual({ kind: 'record', recordId: 'C-780688', go: true });
    expect(exactTarget('T-১০৪৮৫৭৬')).toEqual({ kind: 'record', recordId: 'T-1048576', go: true });
    expect(exactTarget('L-0123456789ab')).toEqual({ kind: 'record', recordId: 'L-0123456789ab', go: true });
  });

  it('reads the other sources\' ids only as written, with the hyphen (round 2, R1)', () => {
    expect(exactTarget('A-224402300')).toEqual({ kind: 'record', recordId: 'A-224402300', go: true });
    expect(exactTarget('wn-op00100015')).toEqual({ kind: 'record', recordId: 'WN-OP00100015', go: true });
    expect(exactTarget('BN-4003')).toEqual({ kind: 'record', recordId: 'BN-4003', go: true });
    // a regional highway, not relief order 545
    expect(exactTarget('R-545')).toBeNull();
    expect(exactTarget('B 12840')).toBeNull();
  });

  it('reads tender numbers, with or without a label, in either digits', () => {
    expect(exactTarget('1048576')).toEqual({ kind: 'tender', tenderId: '1048576', go: true });
    expect(exactTarget('Tender ID: 1048576')).toEqual({ kind: 'tender', tenderId: '1048576', go: true });
    expect(exactTarget('টেন্ডার নং ১০৪৮৫৭৬')).toEqual({ kind: 'tender', tenderId: '1048576', go: true });
    expect(exactTarget('#1048576')).toEqual({ kind: 'tender', tenderId: '1048576', go: true });
  });

  it('offers short numbers (they look like years) without going there', () => {
    expect(exactTarget('2024')).toEqual({ kind: 'tender', tenderId: '2024', go: false });
    expect(exactTarget('12345')?.go).toBe(true);
  });

  it('is not fooled by words that start like a record id or numbers that are not ids', () => {
    for (const q of ['cafe', 'led', 'gaff', 'Pad', 'road', '2024-25', '0', '1234567890', 'kapasia 2024']) expect(exactTarget(q), q).toBeNull();
  });
});

describe('parseQuery', () => {
  it('cleans and cuts the query', () => {
    const q = parseQuery(`  কাপা\u200Dসিয়া   রাস্তা `);
    expect(q.text).toBe('কাপাসিয়া রাস্তা'.normalize('NFC'));
    expect(parseQuery('x'.repeat(500)).text).toHaveLength(MAX_QUERY_LENGTH);
  });

  it('treats a final space as a finished word', () => {
    expect(parseQuery('kapasia ro', { partial: true }).words[1].prefix).toBe(true);
    expect(parseQuery('kapasia ro ', { partial: true }).words[1].prefix).toBe(false);
  });

  it('queryKey makes equal queries equal', () => {
    expect(queryKey(' Kapasia  Road')).toBe(queryKey('kapasia road'));
  });
});
