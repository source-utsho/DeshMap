import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { contactKeys, markOf } from './contact';
import { CODE_MAX_TRIES, CODE_RESEND_SEC, CODE_TTL_SEC, codeHash, dailyMax, newCode, normaliseCode } from './code';

// The rules of a sign-up code (SPEC B9, B11): the parts that need no database.
describe('a code', () => {
  it('has six digits, made at random', () => {
    const codes = Array.from({ length: 200 }, () => newCode());
    for (const c of codes) expect(c).toMatch(/^\d{6}$/);
    expect(new Set(codes).size).toBeGreaterThan(190);
  });

  it('lives 10 minutes, 5 tries, and a new one after 60 seconds', () => {
    expect(CODE_TTL_SEC).toBe(600);
    expect(CODE_MAX_TRIES).toBe(5);
    expect(CODE_RESEND_SEC).toBe(60);
  });

  it('is typed in Latin or Bangla digits, with spaces between', () => {
    expect(normaliseCode('123456')).toBe('123456');
    expect(normaliseCode(' 123 456 ')).toBe('123456');
    expect(normaliseCode('১২৩৪৫৬')).toBe('123456');
    expect(normaliseCode('123-456')).toBe('123456');
    expect(normaliseCode('12345')).toBeNull();
    expect(normaliseCode('1234567')).toBeNull();
    expect(normaliseCode('12345a')).toBeNull();
    expect(normaliseCode('')).toBeNull();
  });

  it('is stored keyed by its mark, so the same code under two marks differs', () => {
    const keys = contactKeys(randomBytes(32).toString('hex'));
    const a = markOf('email', 'e2e-a@example.com', keys);
    const b = markOf('email', 'e2e-b@example.com', keys);
    expect(codeHash(a, '123456', keys, 'file')).not.toBe(codeHash(b, '123456', keys, 'file'));
    expect(codeHash(a, '123456', keys, 'file')).toBe(codeHash(a, '123456', keys, 'file'));
    expect(codeHash(a, '123456', keys, 'file')).not.toContain('123456');
    expect(codeHash(a, '123456', keys, 'file')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const other = contactKeys(randomBytes(32).toString('hex'));
    expect(codeHash(a, '123456', other, 'file')).not.toBe(codeHash(a, '123456', keys, 'file'));
  });

  it('is bound to the sender that carried it: a code shown on the screen is not a texted one (C16 A1)', () => {
    const keys = contactKeys(randomBytes(32).toString('hex'));
    const a = markOf('mobile', '+8801712345678', keys);
    expect(codeHash(a, '123456', keys, 'screen')).not.toBe(codeHash(a, '123456', keys, 'alphasms'));
  });
});

describe('the daily stop', () => {
  it('is 5,000 texts and 20,000 emails when no setting is given', () => {
    expect(dailyMax('mobile', {})).toBe(5000);
    expect(dailyMax('email', {})).toBe(20000);
  });

  it('is the owner’s number when one is given, and the default for nonsense', () => {
    expect(dailyMax('mobile', { DESHMAP_SMS_DAILY_MAX: '200' })).toBe(200);
    expect(dailyMax('email', { DESHMAP_EMAIL_DAILY_MAX: '7' })).toBe(7);
    expect(dailyMax('mobile', { DESHMAP_SMS_DAILY_MAX: '0' })).toBe(0);
    expect(dailyMax('mobile', { DESHMAP_SMS_DAILY_MAX: 'lots' })).toBe(5000);
    expect(dailyMax('mobile', { DESHMAP_SMS_DAILY_MAX: '-3' })).toBe(5000);
    expect(dailyMax('email', { DESHMAP_EMAIL_DAILY_MAX: '1.5' })).toBe(20000);
    // Each way reads its own setting.
    expect(dailyMax('email', { DESHMAP_SMS_DAILY_MAX: '9' })).toBe(20000);
  });
});
