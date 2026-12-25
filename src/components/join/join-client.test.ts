import { afterEach, describe, expect, it, vi } from 'vitest';
import { BN, CATALOG } from '@/lib/i18n/messages';
import {
  addressKey,
  backLine,
  backOf,
  codeFrom,
  facebookStartLine,
  keepShown,
  lineFor,
  looksLikeEmail,
  looksLikeMobile,
  passkeyLine,
  passkeyProblem,
  post,
  returnCandidates,
  roundedWait,
  shownFor,
  waysWords,
  whereOf,
} from './join-client';

describe('codeFrom', () => {
  it('keeps the digits, Bangla ones as Latin, at most six', () => {
    expect(codeFrom('১২৩ ৪৫৬')).toBe('123456');
    expect(codeFrom('12-34-56-78')).toBe('123456');
    expect(codeFrom('abc')).toBe('');
  });
});

describe('looksLikeMobile', () => {
  it('takes a Bangladesh mobile number in the forms people type, Bangla digits too', () => {
    for (const ok of ['01700000000', '+8801700000000', '8801700000000', '০১৭০০০০০০০০', '017-0000 0000', '(017) 00000000']) expect(looksLikeMobile(ok), ok).toBe(true);
  });
  it('refuses what the server would refuse', () => {
    for (const bad of ['', '0171234567', '017000000009', '01212345678', '+4471234567', 'abc']) expect(looksLikeMobile(bad), bad).toBe(false);
  });
});

describe('looksLikeEmail', () => {
  it('wants something@something.something, no spaces', () => {
    expect(looksLikeEmail(' a@b.co ')).toBe(true);
    for (const bad of ['', 'a@b', 'a b@c.d', '@b.co', 'a@.co']) expect(looksLikeEmail(bad), bad).toBe(false);
  });
});

describe('whereOf', () => {
  it('writes a number the local way, in the language’s digits', () => {
    expect(whereOf('mobile', '+880 1700-000000', 'bn')).toBe('০১৭০০০০০০০০');
    expect(whereOf('mobile', '০১৭০০০০০০০০', 'en')).toBe('01700000000');
  });
  it('leaves an email as typed, trimmed', () => {
    expect(whereOf('email', '  Ab1@Example.com ', 'bn')).toBe('Ab1@Example.com');
  });
});

describe('roundedWait', () => {
  it('states seconds under a minute, else whole minutes or hours rounded up', () => {
    expect(roundedWait(45, 'en')).toBe('45 seconds');
    expect(roundedWait(61, 'en')).toBe('2 minutes');
    expect(roundedWait(3599, 'en')).toBe('1 hour');
    expect(roundedWait(3601, 'bn')).toBe('২ ঘণ্টা');
    expect(roundedWait(0, 'en')).toBe('1 second');
  });
});

describe('backOf', () => {
  it('reads the fragment Facebook returns with, and nothing else', () => {
    expect(backOf('#join=name')).toBe('name');
    expect(backOf('#join=done')).toBe('done');
    expect(backOf('#join=')).toBe('open');
    expect(backOf('#join=evil')).toBe('open');
    expect(backOf('#other')).toBeNull();
    expect(backOf('')).toBeNull();
  });

  it('knows every outcome the callback sends (handoff 86)', () => {
    for (const value of ['name', 'done', 'no', 'retry', 'refused', 'taken', 'too_many', 'limited'] as const) expect(backOf(`#join=${value}`)).toBe(value);
  });
});

describe('backLine', () => {
  const keys = new Set(Object.keys(BN.join).map((k) => `join.${k}`));
  it('gives each way back from Facebook that is not a step its own plain line (B5)', () => {
    const lines = (['no', 'retry', 'refused', 'taken', 'too_many', 'limited'] as const).map((b) => backLine(b));
    for (const line of lines) {
      expect(line).not.toBeNull();
      expect(keys.has(line!.key), line!.key).toBe(true);
    }
    expect(new Set(lines.map((l) => l!.key)).size).toBe(lines.length);
  });

  it('gives no line for a step, a tap, or a fragment it does not know', () => {
    for (const b of ['name', 'done', 'open', null] as const) expect(backLine(b)).toBeNull();
  });

  it('says taken and too many in the review’s words (C15 item 25)', () => {
    expect(CATALOG.bn.join['facebook.taken']).toBe('এই Facebook দিয়ে আগে থেকেই আরেকটি অ্যাকাউন্ট আছে। সেই অ্যাকাউন্টে ঢুকুন।');
    expect(CATALOG.en.join['facebook.taken']).toBe('This Facebook is already used by another account. Sign in to that one.');
    expect(CATALOG.bn.join['facebook.too.many']).toBe('এই অ্যাকাউন্টে আর নতুন ঢোকার উপায় যোগ করা যাবে না। আগে একটি সরিয়ে দিন।');
    expect(CATALOG.en.join['facebook.too.many']).toBe('No more ways to sign in can be added to this account. Remove one first.');
  });
});

describe('facebookStartLine', () => {
  const keys = new Set(Object.keys(BN.join).map((k) => `join.${k}`));
  it('words every answer of the start address', () => {
    for (const problem of [{ type: 'offline' }, { type: 'network' }, { type: 'rate_limited', retryAfter: 90 }, { type: 'not_own_page' }, { type: 'bad_return' }, { type: 'signed_out' }, { type: 'http_500' }]) {
      const line = facebookStartLine(problem, 'en');
      expect(keys.has(line.key), `${problem.type} → ${line.key}`).toBe(true);
    }
    expect(facebookStartLine({ type: 'rate_limited', retryAfter: 90 }, 'en')).toEqual({ key: 'join.rate.limited', values: { time: '2 minutes' } });
    expect(facebookStartLine({ type: 'http_500' }, 'en').key).toBe('join.facebook.retry');
  });
});

describe('returnCandidates', () => {
  it('asks to come back to this screen, then to its path, then to the map', () => {
    expect(returnCandidates('/following', '')).toEqual(['/following', '/']);
    expect(returnCandidates('/', '?pane=stories')).toEqual(['/?pane=stories', '/']);
    expect(returnCandidates('/w/abc', '?x=1')).toEqual(['/w/abc?x=1', '/w/abc', '/']);
    expect(returnCandidates('/', '')).toEqual(['/']);
  });

  it('keeps what was tapped where the rest of the query is refused (network step 3, C1)', () => {
    expect(returnCandidates('/w/abc', '?do=post')).toEqual(['/w/abc?do=post', '/w/abc', '/']);
    expect(returnCandidates('/w/abc', '?from=a%2Fb&do=post')).toEqual(['/w/abc?from=a%2Fb&do=post', '/w/abc?do=post', '/w/abc', '/']);
    // Not one of the actions: nothing is asked that was not asked before.
    expect(returnCandidates('/w/abc', '?from=a%2Fb&do=junk')).toEqual(['/w/abc?from=a%2Fb&do=junk', '/w/abc', '/']);
  });
});

describe('lineFor', () => {
  const keys = new Set(Object.keys(BN.join).map((k) => `join.${k}`));
  const all: Array<[Parameters<typeof lineFor>[0], Parameters<typeof lineFor>[1]]> = [
    ['send', { type: 'invalid' }],
    ['send', { type: 'wait', retryAfter: 30 }],
    ['send', { type: 'limited', retryAfter: 4000 }],
    ['send', { type: 'failed' }],
    ['send', { type: 'rate_limited', retryAfter: 100 }],
    ['send', { type: 'offline' }],
    ['send', { type: 'network' }],
    ['send', { type: 'http_500' }],
    ['check', { type: 'wrong_code', triesLeft: 3 }],
    ['check', { type: 'wrong_code', triesLeft: 0 }],
    ['check', { type: 'code_gone' }],
    ['check', { type: 'invalid' }],
    ['check', { type: 'refused' }],
    ['finish', { type: 'name_empty' }],
    ['finish', { type: 'name_too_short' }],
    ['finish', { type: 'name_too_long' }],
    ['finish', { type: 'name_reserved' }],
    ['finish', { type: 'no_proof' }],
    ['finish', { type: 'refused' }],
    ['finish', { type: 'try_again' }],
  ];
  it('gives every answer a line that exists in the words', () => {
    for (const [step, problem] of all) expect(keys.has(lineFor(step, problem, 'mobile', 'en').key), `${step} ${problem.type}`).toBe(true);
  });
  it('says how many tries are left, and that none are', () => {
    expect(lineFor('check', { type: 'wrong_code', triesLeft: 2 }, 'email', 'en')).toEqual({ key: 'join.code.wrong', values: { n: 2 } });
    expect(lineFor('check', { type: 'wrong_code', triesLeft: 0 }, 'email', 'en').key).toBe('join.code.wrong.last');
  });
  it('names the field for a wrong address', () => {
    expect(lineFor('send', { type: 'invalid' }, 'mobile', 'en').key).toBe('join.mobile.invalid');
    expect(lineFor('send', { type: 'invalid' }, 'email', 'en').key).toBe('join.email.invalid');
  });
  it('says how long to wait', () => {
    expect(lineFor('send', { type: 'wait', retryAfter: 42 }, 'email', 'en')).toEqual({ key: 'join.code.wait', values: { n: 42 } });
    expect(lineFor('send', { type: 'limited', retryAfter: 1800 }, 'email', 'en')).toEqual({ key: 'join.send.limited', values: { time: '30 minutes' } });
    expect(lineFor('check', { type: 'rate_limited', retryAfter: 90 }, 'email', 'bn')).toEqual({ key: 'join.rate.limited', values: { time: '২ মিনিট' } });
  });
  it('gives the refused line to a refused address only; a page that is not DeshMap’s own gets the plain try-again line', () => {
    for (const step of ['send', 'check', 'finish'] as const) expect(lineFor(step, { type: 'refused' }, 'email', 'en').key).toBe('join.refused');
    for (const type of ['forbidden', 'not_own_page'])
      for (const step of ['send', 'check', 'finish', 'passkey'] as const) expect(lineFor(step, { type }, 'email', 'en').key, `${step} ${type}`).toBe('join.try.again');
  });
  it('never tells whether an address has an account', () => {
    // The same send answer for a known and an unknown address: the words have no "account" line before the code.
    expect(lineFor('send', { type: 'failed' }, 'email', 'en').key).toBe('join.send.failed');
  });
});

describe('passkeyLine', () => {
  // What /api/auth/login/options and /login/verify answer (src/app/api/auth/login), and what the
  // browser throws when the person closes its prompt.
  it('says a passkey DeshMap does not know is not known', () => {
    expect(passkeyLine({ type: 'unknown_passkey' }, 'en')).toEqual({ key: 'join.passkey.unknown' });
  });
  it('a prompt that ended (no passkey here, or closed) gets one neutral line naming the code ways set up (C15 item 43)', () => {
    const both = { key: 'join.passkey.not.finished' };
    expect(passkeyLine({ type: 'cancelled' }, 'en', ['mobile', 'email', 'facebook'])).toEqual(both);
    expect(passkeyLine(passkeyProblem(Object.assign(new Error('x'), { name: 'NotAllowedError' })), 'en', ['mobile', 'email'])).toEqual(both);
    expect(passkeyLine(passkeyProblem(new DOMException('x', 'AbortError')), 'bn', ['email', 'mobile'])).toEqual(both);
    expect(passkeyLine({ type: 'cancelled' }, 'en', ['mobile', 'facebook'])).toEqual({ key: 'join.passkey.not.finished.mobile' });
    expect(passkeyLine({ type: 'cancelled' }, 'en', ['email'])).toEqual({ key: 'join.passkey.not.finished.email' });
    expect(passkeyLine({ type: 'cancelled' }, 'en', ['facebook'])).toEqual({ key: 'join.passkey.not.finished.none' });
    expect(passkeyLine({ type: 'cancelled' }, 'en')).toEqual({ key: 'join.passkey.not.finished.none' });
  });
  it('says the neutral line in the review’s words, and nothing about any account', () => {
    expect(CATALOG.bn.join['passkey.not.finished']).toBe('পাসকি দিয়ে ঢোকা হয়নি। মোবাইল নম্বর বা ইমেইল দিয়েও ঢুকতে পারেন।');
    expect(CATALOG.en.join['passkey.not.finished']).toBe('Passkey sign-in did not finish. You can also use your mobile number or email.');
    expect(CATALOG.bn.join['passkey.not.finished.mobile']).toBe('পাসকি দিয়ে ঢোকা হয়নি। মোবাইল নম্বর দিয়েও ঢুকতে পারেন।');
    expect(CATALOG.en.join['passkey.not.finished.mobile']).toBe('Passkey sign-in did not finish. You can also use your mobile number.');
    expect(CATALOG.bn.join['passkey.not.finished.email']).toBe('পাসকি দিয়ে ঢোকা হয়নি। ইমেইল দিয়েও ঢুকতে পারেন।');
    expect(CATALOG.en.join['passkey.not.finished.email']).toBe('Passkey sign-in did not finish. You can also use your email.');
    expect(CATALOG.bn.join['passkey.not.finished.none']).toBe('পাসকি দিয়ে ঢোকা হয়নি।');
    expect(CATALOG.en.join['passkey.not.finished.none']).toBe('Passkey sign-in did not finish.');
    for (const lang of ['bn', 'en'] as const) {
      for (const [k, v] of Object.entries(CATALOG[lang].join)) if (k.startsWith('passkey.not.finished')) expect(v, k).not.toMatch(/account|অ্যাকাউন্ট|Facebook/);
    }
  });
  it('gives the plain lines to every other answer', () => {
    expect(passkeyLine({ type: 'expired' }, 'en')?.key).toBe('join.try.again');
    expect(passkeyLine({ type: 'not_verified' }, 'en')?.key).toBe('join.try.again');
    expect(passkeyLine({ type: 'forbidden' }, 'en')?.key).toBe('join.try.again');
    expect(passkeyLine(passkeyProblem(new TypeError('boom')), 'en')?.key).toBe('join.try.again');
    expect(passkeyLine({ type: 'rate_limited', retryAfter: 120 }, 'en')).toEqual({ key: 'join.rate.limited', values: { time: '2 minutes' } });
    expect(passkeyLine({ type: 'network' }, 'en')?.key).toBe('join.network');
  });
});

describe('the preview code kept for an address', () => {
  it('is one address however it is typed', () => {
    expect(addressKey('mobile', '+880 1700-000000')).toBe(addressKey('mobile', '০১৭০০০০০০০০'));
    expect(addressKey('email', ' A@Example.com ')).toBe(addressKey('email', 'a@example.com'));
    expect(addressKey('email', 'a@example.com')).not.toBe(addressKey('mobile', 'a@example.com'));
  });
  it('is shown again while the code lives, for that address only', () => {
    const kept = new Map();
    const now = 1_000_000;
    keepShown(kept, addressKey('mobile', '01700000000'), '482913', now);
    expect(shownFor(kept, addressKey('mobile', '+8801700000000'), now + 30_000)).toBe('482913');
    expect(shownFor(kept, addressKey('mobile', '01700000001'), now + 30_000)).toBeUndefined();
    // A code lives 10 minutes (SPEC §5 "Code sent").
    expect(shownFor(kept, addressKey('mobile', '01700000000'), now + 10 * 60_000)).toBeUndefined();
    keepShown(kept, addressKey('mobile', '01700000000'), '111222', now + 61_000);
    expect(shownFor(kept, addressKey('mobile', '01700000000'), now + 62_000)).toBe('111222');
  });
  it('is not kept for a send that showed nothing (a real text or mail)', () => {
    const kept = new Map();
    keepShown(kept, addressKey('email', 'a@example.com'), undefined, 0);
    expect(shownFor(kept, addressKey('email', 'a@example.com'), 1)).toBeUndefined();
  });
});

describe('waysWords', () => {
  const NAMES = {
    mobile: { bn: ['মোবাইল', 'নম্বর'], en: ['Mobile', 'number'] },
    email: { bn: ['ইমেইল'], en: ['email', 'Email'] },
    facebook: { bn: ['Facebook'], en: ['Facebook'] },
  } as const;
  const all = ['mobile', 'email', 'facebook'] as const;
  const subsets = [1, 2, 3, 4, 5, 6, 7].map((bits) => all.filter((_, i) => bits & (1 << i)));
  const text = (lang: 'bn' | 'en', key: string) => {
    const message = CATALOG[lang].join[key.slice('join.'.length)];
    return typeof message === 'string' ? message : '';
  };

  it('keeps the spec’s words when every way is set up', () => {
    expect(waysWords(['mobile', 'email', 'facebook'])).toEqual({ under: 'join.under', promise: 'join.promise', returning: 'join.returning' });
    expect(waysWords(['facebook', 'email', 'mobile'])).toEqual({ under: 'join.under', promise: 'join.promise', returning: 'join.returning' });
  });

  it('names only the ways set up, in both languages', () => {
    for (const ways of subsets) {
      const words = waysWords(ways);
      for (const lang of ['bn', 'en'] as const) {
        for (const key of [words.under, words.promise, words.returning]) {
          expect(key, ways.join('+')).not.toBeNull();
          const line = text(lang, key!);
          expect(line, `${lang} ${key}`).not.toBe('');
          for (const way of all) {
            if (!ways.includes(way)) for (const word of NAMES[way][lang]) expect(line, `${lang} ${key} names ${way}`).not.toContain(word);
          }
        }
      }
    }
  });

  it('has nothing to promise when no way is set up', () => {
    expect(waysWords([])).toEqual({ under: null, promise: null, returning: null });
    expect(waysWords(['passkey'])).toEqual({ under: null, promise: null, returning: null });
  });

  // C17 item 5: DeshMap sends nothing to a number or address but codes, so the promise says only that.
  it('promises only to let the person sign in again, never to write to them', () => {
    for (const ways of subsets) {
      const { promise } = waysWords(ways);
      expect(text('bn', promise!), ways.join('+')).toMatch(/শুধু আপনাকে আবার ঢুকতে দেওয়ার জন্য।$/);
      expect(text('en', promise!), ways.join('+')).toMatch(/only to let you sign in again\.$/);
      expect(text('bn', promise!)).not.toContain('যোগাযোগ');
      expect(text('en', promise!)).not.toContain('reach you');
    }
  });
});

describe('post', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the whole problem body, retryAfter from the header when the body has none', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ type: 'wrong_code', triesLeft: 3 }), { status: 400, headers: { 'content-type': 'application/problem+json' } })),
    );
    expect(await post('/api/auth/code/check', { code: '1' })).toEqual({ ok: false, status: 400, problem: { type: 'wrong_code', triesLeft: 3 } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('busy', { status: 429, headers: { 'retry-after': '12' } })));
    expect(await post('/x', {})).toEqual({ ok: false, status: 429, problem: { type: 'rate_limited', retryAfter: 12 } });
  });

  it('answers offline without asking, network when the request fails', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await post('/x', {})).toEqual({ ok: false, status: 0, problem: { type: 'offline' } });
    expect(fetch).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('failed'))));
    expect(await post('/x', {})).toEqual({ ok: false, status: 0, problem: { type: 'network' } });
  });

  it('returns the data of a good answer, GET without a body', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ ways: ['email'] }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await post('/api/auth/ways', undefined, 'GET')).toEqual({ ok: true, status: 200, data: { ways: ['email'] } });
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', body: undefined });
  });
});
