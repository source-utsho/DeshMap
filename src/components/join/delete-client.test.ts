import { describe, expect, it } from 'vitest';
import { BN, CATALOG } from '@/lib/i18n/messages';
import { DELETED_HASH, deletedBack, deleteLineFor, doneLineFor, JUST_DELETED_KEY, leftUnclear, markJustDeleted, takeJustDeleted } from './delete-client';

const EN = CATALOG.en;
const has = (key: string) => key.startsWith('join.') && key.slice(5) in BN.join && key.slice(5) in EN.join;

describe('deleteLineFor (POST /api/auth/account/delete)', () => {
  const answers = ['signed_out', 'not_own_page', 'forbidden', 'rate_limited', 'offline', 'network', 'invalid', 'not_found', 'http_500', 'http_404', 'unknown'];

  it('gives every answer that is not 200 a plain line in both languages', () => {
    for (const code of answers) {
      const line = deleteLineFor(code, false);
      expect(has(line.key), `${code} → ${line.key}`).toBe(true);
      expect(line.key).not.toBe('join.delete.done');
    }
  });

  it('says nothing was deleted when the server refused before deleting', () => {
    // 401, 403, 429 and no connection are all answered before deleteAccount runs.
    for (const code of ['signed_out', 'not_own_page', 'forbidden', 'rate_limited', 'offline']) {
      const key = deleteLineFor(code, false).key.slice(5);
      expect(BN.join[key as keyof typeof BN.join], code).toMatch(/কিছু মোছা হয়নি/);
      expect(EN.join[key as keyof typeof EN.join], code).toMatch(/nothing was deleted/i);
    }
  });

  it('never says nothing was deleted when it cannot know', () => {
    // A broken connection or a server error may come after the deletion was made.
    for (const code of ['network', 'http_500']) {
      const key = deleteLineFor(code, false).key.slice(5);
      expect(EN.join[key as keyof typeof EN.join], code).not.toMatch(/nothing was deleted/i);
      expect(BN.join[key as keyof typeof BN.join], code).not.toMatch(/কিছু মোছা হয়নি/);
    }
  });

  it('keeps the four kinds of refusal apart', () => {
    const keys = ['signed_out', 'not_own_page', 'rate_limited', 'offline', 'network'].map((c) => deleteLineFor(c, false).key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(deleteLineFor('forbidden', false)).toEqual(deleteLineFor('not_own_page', false));
  });

  it('after a broken connection, signed out most probably means it was deleted', () => {
    expect(deleteLineFor('signed_out', true).key).toBe('join.delete.error.signed_out.after');
    expect(deleteLineFor('signed_out', true).key).not.toBe(deleteLineFor('signed_out', false).key);
  });

  // Fix round, point 1: every (answer × afterBreak) pair.
  const expected: Record<string, [string, string]> = {
    signed_out: ['join.delete.error.signed_out', 'join.delete.error.signed_out.after'],
    not_own_page: ['join.delete.error.forbidden', 'join.delete.error.unknown'],
    forbidden: ['join.delete.error.forbidden', 'join.delete.error.unknown'],
    rate_limited: ['join.delete.error.rate_limited', 'join.delete.error.unknown'],
    offline: ['join.delete.error.offline', 'join.delete.error.unknown'],
    network: ['join.delete.error.network', 'join.delete.error.network'],
    invalid: ['join.delete.error.generic', 'join.delete.error.generic'],
    not_found: ['join.delete.error.generic', 'join.delete.error.generic'],
    http_500: ['join.delete.error.generic', 'join.delete.error.generic'],
    http_404: ['join.delete.error.generic', 'join.delete.error.generic'],
    unknown: ['join.delete.error.generic', 'join.delete.error.generic'],
  };
  for (const [code, [before, after]] of Object.entries(expected)) {
    it(`${code}: ${before} first, ${after} after a try that got no clear answer`, () => {
      expect(deleteLineFor(code, false).key).toBe(before);
      expect(deleteLineFor(code, true).key).toBe(after);
      expect(has(after)).toBe(true);
    });
  }

  it('after a try that got no clear answer, no line says nothing was deleted', () => {
    for (const code of answers) {
      const key = deleteLineFor(code, true).key.slice(5);
      expect(EN.join[key as keyof typeof EN.join], code).not.toMatch(/nothing was deleted/i);
      expect(BN.join[key as keyof typeof BN.join], code).not.toMatch(/কিছু মোছা হয়নি/);
    }
  });

  it('the not-known line says it is not known and to reload the page to see', () => {
    expect(EN.join['delete.error.unknown']).toMatch(/not known whether the account was deleted/);
    expect(EN.join['delete.error.unknown']).toMatch(/reload the page/i);
    expect(BN.join['delete.error.unknown']).toMatch(/জানা যায়নি/);
    expect(BN.join['delete.error.unknown']).toMatch(/আবার লোড/);
  });

  it('a broken connection and a server error leave it unclear; the refusals before deleting do not', () => {
    for (const code of ['network', 'http_500', 'http_502', 'unknown', 'invalid']) expect(leftUnclear(code), code).toBe(true);
    for (const code of ['signed_out', 'not_own_page', 'forbidden', 'rate_limited', 'offline']) expect(leftUnclear(code), code).toBe(false);
  });
});

describe('the one-time "just deleted" flag (fix round, point 3)', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      size: () => m.size,
    };
  };
  const broken = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
    removeItem: () => {
      throw new Error('denied');
    },
  };

  it('is read once and removed', () => {
    const store = memory();
    expect(markJustDeleted(store)).toBe(true);
    expect(store.getItem(JUST_DELETED_KEY)).not.toBeNull();
    expect(takeJustDeleted(store)).toBe('yes');
    expect(store.size()).toBe(0);
    expect(takeJustDeleted(store)).toBe('no');
  });

  it('says it cannot know when storage cannot be used', () => {
    expect(markJustDeleted(broken)).toBe(false);
    expect(takeJustDeleted(broken)).toBe('unknown');
    expect(takeJustDeleted(null)).toBe('unknown');
  });

  it('shows the line only for the fragment and the flag of this browser', () => {
    expect(doneLineFor(DELETED_HASH, 'yes')).toBe('done');
    expect(doneLineFor(DELETED_HASH, 'no')).toBeNull();
    expect(doneLineFor(DELETED_HASH, 'unknown')).toBe('maybe');
    expect(doneLineFor('', 'yes')).toBeNull();
    expect(doneLineFor('#other', 'unknown')).toBeNull();
  });

  it('the fallback claims nothing about this visitor', () => {
    expect(EN.join['delete.done.maybe']).toBe('If you had an account here, it has been deleted.');
    expect(BN.join['delete.done.maybe']).toMatch(/যদি/);
  });
});

describe('deletedBack', () => {
  it('reads only its own fragment', () => {
    expect(DELETED_HASH).toBe('#account-deleted');
    expect(deletedBack('#account-deleted')).toBe(true);
    expect(deletedBack('')).toBe(false);
    expect(deletedBack('#join=done')).toBe(false);
    expect(deletedBack('#account-deleted-x')).toBe(false);
  });
});

describe('the words of the delete screen', () => {
  it('names the button exactly', () => {
    expect(BN.join['delete.button']).toBe('অ্যাকাউন্ট মুছুন');
    expect(EN.join['delete.button']).toBe('Delete account');
  });

  it('the blocked line says only that the same ways cannot join again (fix round, point 2)', () => {
    expect(EN.join['delete.final.blocked']).toMatch(/same number, email or Facebook cannot be used to join again/);
    expect(EN.join['delete.final.blocked']).not.toMatch(/blocked/i);
    expect(BN.join['delete.final.blocked']).toMatch(/একই নম্বর, ইমেইল বা Facebook/);
    expect(BN.join['delete.final.blocked']).not.toMatch(/বন্ধ/);
  });

  it('says what happens in the words of SPEC §5', () => {
    expect(BN.join['delete.what']).toBe(
      'অ্যাকাউন্ট, ঢোকার উপায় (জমা রাখা নম্বর, ইমেইল ও Facebook সহ), অনুসরণ ও এলাকা এখনই মুছে যাবে। অপেক্ষায় থাকা পাঠানো তথ্য তুলে নেওয়া হবে। অনুমোদিত ছবি ও রিপোর্ট থাকবে, তবে আপনার সাথে কোনো যোগ থাকবে না।',
    );
    expect(EN.join['delete.what']).toBe(
      'The account, its ways to sign in (with the stored number, email and Facebook), its follows and its areas are deleted now. What is still waiting is withdrawn. Approved photos and reports stay, with no link to you.',
    );
  });

  it('has every delete line in Bangla and English, the Bangla in Bangla', () => {
    const keys = Object.keys(BN.join).filter((k) => k.startsWith('delete.'));
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) {
      const bn = BN.join[k as keyof typeof BN.join] as string;
      const en = EN.join[k as keyof typeof EN.join] as string;
      expect(en, k).toBeTruthy();
      expect(/[ঀ-৿]/.test(bn), k).toBe(true);
      expect(bn, k).not.toBe(en);
    }
  });
});
