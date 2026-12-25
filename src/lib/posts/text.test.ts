import { describe, expect, it } from 'vitest';
import { letterCount } from '../contrib/rules';
import { checkAskText, checkCommentText, checkPostText } from './text';

// How long a post, a comment and a request for removal may be (docs/specs/network-3-posts, C3, C31,
// C39), and that the words come out as they went in (C72).

const FAMILY = '👨‍👩‍👧‍👦'; // one letter to a reader, seven code points

describe.each([
  ['a post', checkPostText, 500],
  ['a comment', checkCommentText, 300],
  ['a request for removal', checkAskText, 1_000],
] as const)('%s', (_, check, max) => {
  it.each(['a', 'ক', 'ক্ষ', 'কি'])('has room for its letters and not one more, counted as people count them: %s', (letter) => {
    expect(letterCount(letter)).toBe(1);
    expect(check(letter.repeat(max))).toEqual({ ok: true, text: letter.repeat(max) });
    expect(check(letter.repeat(max + 1))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('counts the letters that are kept, not the spaces around them', () => {
    expect(check(`\n  ${'ক'.repeat(max)}  \n`)).toEqual({ ok: true, text: 'ক'.repeat(max) });
  });

  it('is refused before the table would refuse it, which stops at four code points a letter', () => {
    const most = Math.floor((max * 4) / 7);
    expect(check(FAMILY.repeat(most)).ok).toBe(true);
    expect(check(FAMILY.repeat(most + 1))).toEqual({ ok: false, reason: 'too_long' });
  });

  it.each(['', '   ', '\n \t\n', '\u200b', '\u202e\u202c', '\u200d', '\u200c \u200d', '\u3164', '\u00ad', '\u2800', ' \u2800\u200b'])('with nothing in it that can be seen is empty: %j', (blank) => {
    expect(check(blank)).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('the words stay as they were typed', () => {
  it.each([
    ['a web address', 'দেখুন https://example.com/a?b=1&c=%E0%A6%95#x এখানে'],
    ['markup', '<b>ভাঙা</b> <script>alert(1)</script> &amp; "\'`${x}'],
    ['the joiner inside a Bangla word', 'র‍্যাব ও র\u200d্যালি, উদ্\u200cযাপন'],
    ['lines, and one empty line between them', 'রাস্তা ভাঙা।\nতিন বছর ধরে।\n\nকেউ আসে না।'],
    ['a face with parts joined', `কাজ শেষ ${FAMILY}`],
  ])('%s', (_, text) => {
    expect(checkPostText(text)).toEqual({ ok: true, text });
  });

  it('but for what cannot be seen and can deceive: control characters and marks that turn the direction', () => {
    expect(checkPostText('কাজ\u202eশেষ\u202c \u0007হয়নি\u200f')).toEqual({ ok: true, text: 'কাজশেষ হয়নি'.normalize('NFC') });
  });
});
