import { describe, expect, it } from 'vitest';
import { IDENTITY_ID, newIdentityId, sessionKey, sign, signedValue, verifySigned } from './token';

const KEY = sessionKey('0123456789abcdef'.repeat(4));
const OTHER = sessionKey('fedcba9876543210'.repeat(4));

describe('identity token', () => {
  it('makes random ids of the shape app.identity accepts', () => {
    const a = newIdentityId();
    const b = newIdentityId();
    expect(a).toMatch(IDENTITY_ID);
    expect(a).not.toBe(b);
  });
  it('verifies its own signature and nothing else', () => {
    const token = signedValue('abc', KEY, 'identity:v1');
    expect(verifySigned(token, KEY, 'identity:v1')).toBe('abc');
    expect(verifySigned(token, OTHER, 'identity:v1')).toBeNull();
    expect(verifySigned(token, KEY, 'session:v1')).toBeNull();
    expect(verifySigned(`abd.${sign('abc', KEY, 'identity:v1')}`, KEY, 'identity:v1')).toBeNull();
    expect(verifySigned(token.slice(0, -2), KEY, 'identity:v1')).toBeNull();
    for (const bad of ['', '.', 'abc', 'abc.', '.sig', null, undefined, 'x'.repeat(600)]) expect(verifySigned(bad, KEY, 'identity:v1')).toBeNull();
  });
  it('refuses a missing or weak key', () => {
    expect(() => sessionKey('')).toThrow(/DESHMAP_SESSION_KEY/);
    expect(() => sessionKey('short')).toThrow(/DESHMAP_SESSION_KEY/);
  });
});
