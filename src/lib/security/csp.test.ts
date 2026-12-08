import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';

const parse = (csp: string) => Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

describe('buildCsp', () => {
  const prod = parse(buildCsp({ nonce: 'abc123', dev: false }));

  it('allows only this origin by default and names no other host anywhere', () => {
    expect(prod['default-src']).toEqual(["'self'"]);
    expect(buildCsp({ nonce: 'abc123', dev: false })).not.toMatch(/https?:|\*/);
  });
  it('runs only scripts that carry the nonce, and never eval in production', () => {
    expect(prod['script-src']).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(prod['script-src']).not.toContain("'unsafe-inline'");
    expect(parse(buildCsp({ nonce: 'x', dev: true }))['script-src']).toContain("'unsafe-eval'");
  });
  it('gives MapLibre what it needs', () => {
    expect(prod['worker-src']).toEqual(["'self'", 'blob:']);
    expect(prod['img-src']).toEqual(["'self'", 'data:', 'blob:']);
    expect(prod['connect-src']).toEqual(["'self'"]);
  });
  it('cannot be framed, and plugins are off', () => {
    expect(prod['frame-ancestors']).toEqual(["'none'"]);
    expect(prod['object-src']).toEqual(["'none'"]);
    expect(prod['base-uri']).toEqual(["'self'"]);
  });
});
