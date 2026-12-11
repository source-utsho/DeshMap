import { describe, expect, it } from 'vitest';
import { sessionKey, signedValue } from '../identity/token';
import { relyingParty, secureCookies } from './rp';
import { adminKeyMatches, hashToken, newToken, readSessionCookie, sessionCookieValue } from './tokens';

describe('adminKeyMatches', () => {
  const KEY = 'k'.repeat(48);
  it('matches only the configured key', () => {
    expect(adminKeyMatches(KEY, KEY)).toBe(true);
    expect(adminKeyMatches(KEY.slice(0, -1), KEY)).toBe(false);
    expect(adminKeyMatches(KEY + 'x', KEY)).toBe(false);
    expect(adminKeyMatches('', KEY)).toBe(false);
    expect(adminKeyMatches(null, KEY)).toBe(false);
    expect(adminKeyMatches('x'.repeat(600), KEY)).toBe(false);
  });

  it('keeps the console shut when the key is unset or too short to be a key', () => {
    expect(adminKeyMatches('', '')).toBe(false);
    expect(adminKeyMatches('short', 'short')).toBe(false);
    expect(adminKeyMatches('anything', undefined)).toBe(false);
  });
});

describe('session tokens', () => {
  const key = sessionKey('ab'.repeat(32));
  it('are random, hashed for storage, and read back only when signed for sessions', () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newToken()).not.toBe(token);
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).toBe(hashToken(token));
    const cookie = sessionCookieValue(token, key);
    expect(readSessionCookie(cookie, key)).toBe(token);
    // Signed by another key, or for another purpose (an identity cookie, an admin cookie), it is nothing.
    expect(readSessionCookie(cookie, sessionKey('cd'.repeat(32)))).toBeNull();
    expect(readSessionCookie(signedValue(token, key, 'identity:v1'), key)).toBeNull();
    expect(readSessionCookie(signedValue(token, key, 'admin:v1'), key)).toBeNull();
    expect(readSessionCookie(`${token}.forged`, key)).toBeNull();
    expect(readSessionCookie(undefined, key)).toBeNull();
  });
});

describe('relyingParty', () => {
  it('binds passkeys to the configured public origin', () => {
    const request = new Request('http://127.0.0.1:3220/api/auth/login/options', { method: 'POST', headers: { host: 'evil.example' } });
    expect(relyingParty(request, 'https://deshmap.example.org')).toEqual({ id: 'deshmap.example.org', origin: 'https://deshmap.example.org', name: 'DeshMap' });
  });

  it('in development, uses the host the request came to', () => {
    const request = new Request('http://localhost:3246/api/auth/login/options', { method: 'POST', headers: { host: 'localhost:3246' } });
    // '' is "none configured" whatever the shell's settings say (undefined would read DESHMAP_ORIGIN).
    expect(relyingParty(request, '')).toEqual({ id: 'localhost', origin: 'http://localhost:3246', name: 'DeshMap' });
  });

  it('marks cookies Secure on an https origin', () => {
    expect(secureCookies('https://deshmap.example.org')).toBe(true);
    expect(secureCookies('http://localhost:3246')).toBe(false);
  });
});
