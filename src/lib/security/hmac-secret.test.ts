import { describe, expect, it } from 'vitest';
import { hmacSecret } from './hmac-secret';

describe('hmacSecret', () => {
  it('uses DESHMAP_SESSION_KEY when it is set', () => {
    expect(hmacSecret({ DESHMAP_SESSION_KEY: 'k', NODE_ENV: 'production' })).toBe('k');
  });

  it('fails closed in production without the key', () => {
    expect(() => hmacSecret({ NODE_ENV: 'production' })).toThrow(/DESHMAP_SESSION_KEY/);
    expect(() => hmacSecret({ NODE_ENV: 'production', DESHMAP_SESSION_KEY: '' })).toThrow(/DESHMAP_SESSION_KEY/);
  });

  it('falls back to a development key outside production only', () => {
    expect(hmacSecret({ NODE_ENV: 'development' })).toBe('deshmap-dev-only');
    expect(hmacSecret({ NODE_ENV: 'test' })).toBe('deshmap-dev-only');
  });
});
