import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '@/lib/i18n/messages';
import { geolocationLine, positionProblemLine } from './position-client';

/** Every line a key of the contrib words in both languages. */
function exists(key: string) {
  const [ns, ...rest] = key.split('.');
  expect(ns, key).toBe('contrib');
  const k = rest.join('.');
  expect(CATALOG.bn.contrib, key).toHaveProperty([k]);
  expect(CATALOG.en.contrib, key).toHaveProperty([k]);
}

describe('the lines of a position that set nothing', () => {
  it('names each answer of POST /api/auth/position and of the sheet’s post() plainly', () => {
    expect(positionProblemLine('outside')).toEqual({ key: 'contrib.position.outside' });
    expect(positionProblemLine('too_coarse')).toEqual({ key: 'contrib.position.too_coarse' });
    expect(positionProblemLine('stale')).toEqual({ key: 'contrib.position.stale' });
    expect(positionProblemLine('rate_limited')).toEqual({ key: 'contrib.position.rate_limited' });
    expect(positionProblemLine('signed_out')).toEqual({ key: 'contrib.position.signedOut' });
    expect(positionProblemLine('blocked')).toEqual({ key: 'contrib.position.blocked' });
    expect(positionProblemLine('offline')).toEqual({ key: 'contrib.position.offline' });
    for (const other of ['not_own_page', 'bad_request', 'invalid', 'here_off', '500']) {
      expect(positionProblemLine(other), other).toEqual({ key: 'contrib.position.failed' });
    }
    for (const type of ['outside', 'too_coarse', 'stale', 'rate_limited', 'signed_out', 'blocked', 'offline', 'x']) exists(positionProblemLine(type).key);
  });

  it('tells leave refused from a phone that found nothing, for each button', () => {
    const denied = { code: 1 } as GeolocationPositionError;
    const timeout = { code: 3 } as GeolocationPositionError;
    expect(geolocationLine(denied, false)).toEqual({ key: 'contrib.position.denied' });
    expect(geolocationLine(denied, true)).toEqual({ key: 'contrib.position.denied.here' });
    expect(geolocationLine(timeout, false)).toEqual({ key: 'contrib.position.unavailable' });
    expect(geolocationLine(null, true)).toEqual({ key: 'contrib.position.unavailable.here' });
    for (const e of [denied, timeout, null]) for (const here of [true, false]) exists(geolocationLine(e, here).key);
  });
});

describe('the position rule in the screens’ code (SPEC §7)', () => {
  const files = ['WhereIAm.tsx', 'HereToggle.tsx', 'PositionRow.tsx', 'position-client.ts', 'AreaRow.tsx'].map((f) => [f, readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')] as const);

  it('reads a position only in the one-shot read a press calls, never by watching', () => {
    for (const [name, src] of files) {
      expect(src, name).not.toMatch(/watchPosition/);
      const reads = src.match(/getCurrentPosition\(/g)?.length ?? 0;
      expect(reads, name).toBe(name === 'position-client.ts' ? 1 : 0);
    }
  });

  it('keeps no coordinate in storage or a log line', () => {
    for (const [name, src] of files) {
      expect(src, name).not.toMatch(/localStorage|sessionStorage|indexedDB|console\.(log|info|warn|error)/);
    }
  });
});
