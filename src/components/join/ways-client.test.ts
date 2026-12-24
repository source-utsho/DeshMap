import { describe, expect, it } from 'vitest';
import { BN, CATALOG } from '@/lib/i18n/messages';
import { addLineFor, canAddContact, canRemove, maskedFor, meBackOf, wayLabel } from './ways-client';

const EN = CATALOG.en;
const keys = new Set([...Object.keys(BN.join).map((k) => `join.${k}`), ...Object.keys(BN.contrib).map((k) => `contrib.${k}`)]);
const enKeys = new Set([...Object.keys(EN.join).map((k) => `join.${k}`), ...Object.keys(EN.contrib).map((k) => `contrib.${k}`)]);

describe('canRemove (PLAN §2 o: the last way in stays)', () => {
  it('counts passkeys and ways together: a way goes only while two or more are left', () => {
    expect(canRemove(0, 0)).toBe(false);
    expect(canRemove(1, 0)).toBe(false);
    expect(canRemove(0, 1)).toBe(false);
    expect(canRemove(1, 1)).toBe(true);
    expect(canRemove(2, 0)).toBe(true);
    expect(canRemove(0, 2)).toBe(true);
  });
});

describe('canAddContact', () => {
  it('stops at the most ways an account may have (passkeys are not counted)', () => {
    expect(canAddContact(0, 5)).toBe(true);
    expect(canAddContact(4, 5)).toBe(true);
    expect(canAddContact(5, 5)).toBe(false);
    expect(canAddContact(6, 5)).toBe(false);
  });
});

describe('maskedFor', () => {
  it('writes a number in the language’s digits and leaves an email as it is', () => {
    expect(maskedFor('mobile', '01•••••••89', 'bn')).toBe('০১•••••••৮৯');
    expect(maskedFor('mobile', '01•••••••89', 'en')).toBe('01•••••••89');
    expect(maskedFor('email', 'r•••@gmail.com', 'bn')).toBe('r•••@gmail.com');
    expect(maskedFor('email', 'r1•••@example.com', 'bn')).toBe('r1•••@example.com');
    expect(maskedFor('facebook', null, 'bn')).toBe('');
  });
});

describe('addLineFor (POST /api/auth/way/add)', () => {
  const all = ['way_taken', 'already_added', 'too_many_ways', 'blocked', 'signed_out', 'not_set_up', 'wrong_code', 'code_gone', 'invalid', 'rate_limited', 'offline', 'network', 'refused', 'http_500'];

  it('gives every answer a line that exists in both languages’ words', () => {
    for (const type of all) {
      const line = addLineFor({ type, triesLeft: 2, retryAfter: 90 }, 'email', 'en', 5);
      expect(keys.has(line.key), type).toBe(true);
      expect(enKeys.has(line.key), type).toBe(true);
    }
  });

  it('says "sign in with it instead" for an address of another account (SPEC §5 "Way already used")', () => {
    expect(addLineFor({ type: 'way_taken' }, 'mobile', 'bn', 5)).toEqual({ key: 'contrib.me.way.taken' });
    expect(BN.contrib['me.way.taken']).toBe('এটি দিয়ে আগে থেকেই একটি অ্যাকাউন্ট আছে। সেটি দিয়ে ঢুকুন।');
    expect(EN.contrib['me.way.taken']).toBe('An account already uses this. Sign in with it instead.');
  });

  it('says the most ways with the number, and leaves code answers to the join words', () => {
    expect(addLineFor({ type: 'too_many_ways' }, 'email', 'en', 5)).toEqual({ key: 'contrib.me.way.tooMany', values: { n: 5 } });
    expect(addLineFor({ type: 'wrong_code', triesLeft: 2 }, 'email', 'en', 5)).toEqual({ key: 'join.code.wrong', values: { n: 2 } });
    expect(addLineFor({ type: 'code_gone' }, 'email', 'en', 5)).toEqual({ key: 'join.code.gone' });
  });
});

describe('meBackOf (the `#join=` a return from Facebook brings to /me)', () => {
  it('reads every outcome the callback gives', () => {
    expect(meBackOf('#join=done', 5)).toEqual({ toast: { key: 'contrib.me.way.added.facebook' } });
    expect(meBackOf('#join=taken', 5)).toEqual({ line: { key: 'contrib.me.way.taken' } });
    expect(meBackOf('#join=too_many', 5)).toEqual({ line: { key: 'contrib.me.way.tooMany', values: { n: 5 } } });
    expect(meBackOf('#join=no', 5)).toEqual({ line: { key: 'contrib.me.way.fb.no' } });
    expect(meBackOf('#join=refused', 5)).toEqual({ line: { key: 'contrib.me.way.fb.refused' } });
    expect(meBackOf('#join=limited', 5)).toEqual({ line: { key: 'contrib.me.way.fb.limited' } });
    expect(meBackOf('#join=retry', 5)).toEqual({ line: { key: 'contrib.me.way.fb.retry' } });
    expect(meBackOf('#join=whatever', 5)).toEqual({ line: { key: 'contrib.me.way.fb.retry' } });
  });

  it('ignores any other fragment', () => {
    expect(meBackOf('', 5)).toBeNull();
    expect(meBackOf('#mine-h', 5)).toBeNull();
  });

  it('only names words that exist', () => {
    for (const v of ['done', 'taken', 'too_many', 'no', 'refused', 'limited', 'retry']) {
      const back = meBackOf(`#join=${v}`, 5)!;
      const line = 'toast' in back ? back.toast : back.line;
      expect(keys.has(line.key), v).toBe(true);
    }
  });
});

describe('the review of C11 part b (C15 items 31, 35)', () => {
  it('a remove button names the way, its shortened value and the date it was added', () => {
    expect(wayLabel('Remove', ['Email', 'e•••@example.com', 'Added 25 Dec 2026'])).toBe('Remove: Email, e•••@example.com, Added 25 Dec 2026');
    expect(wayLabel('Remove', ['Facebook account', '', 'Added 1 Dec 2026'])).toBe('Remove: Facebook account, Added 1 Dec 2026');
  });

  it('writes “DeshMap-এর” as one word', () => {
    expect(CATALOG.bn.contrib['me.way.remove.facebook']).toContain('DeshMap-এর');
    expect(CATALOG.bn.contrib['me.way.remove.facebook']).not.toContain('DeshMap এর');
  });
});
