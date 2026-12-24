import { describe, expect, it } from 'vitest';
import { BN, CATALOG } from '@/lib/i18n/messages';
import { DELETED_HASH, deletedBack, deleteLineFor } from './delete-client';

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
    expect(deleteLineFor('rate_limited', true)).toEqual(deleteLineFor('rate_limited', false));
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

  it('says what happens in the words of SPEC §5', () => {
    expect(BN.join['delete.what']).toBe(
      'অ্যাকাউন্ট, ঢোকার উপায় (জমা রাখা নম্বর, ইমেইল ও Facebook সহ), অনুসরণ ও এলাকা এখনই মুছে যাবে। অপেক্ষায় থাকা জমা তুলে নেওয়া হবে। অনুমোদিত ছবি ও রিপোর্ট থাকবে, তবে আপনার সাথে কোনো যোগ থাকবে না।',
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
