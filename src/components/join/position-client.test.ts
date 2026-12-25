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

describe('what "Where I am now" alone keeps (C15 item 38)', () => {
  const spec = readFileSync(new URL('../../../docs/specs/network-2-sign-up/SPEC.md', import.meta.url), 'utf8');
  const row = spec.split('\n').find((l) => l.startsWith('| Where I am now, what is kept'));

  it('is a row of SPEC §5, marked as the orchestrator’s wording, with both languages word for word', () => {
    expect(row, 'SPEC §5 row').toBeDefined();
    expect(row).toMatch(/orchestrator.s wording, owner-changeable/);
    expect(row).toContain(`| ${CATALOG.bn.contrib['position.whereNow.kept']} | ${CATALOG.en.contrib['position.whereNow.kept']} |`);
  });

  it('names the account page by its own title, in Bangla and in English', () => {
    expect(CATALOG.bn.contrib['position.whereNow.kept']).toContain(`“${CATALOG.bn.contrib['me.title']}”`);
    // And in English by its English title, “My page” (fix round, point 3).
    expect(CATALOG.en.contrib['position.whereNow.kept']).toBe(`Only your latest position is kept. You can delete it any time on “${CATALOG.en.contrib['me.title']}”.`);
  });

  it('the stored position’s lead says that deleting it turns “keep” off', () => {
    for (const lang of ['bn', 'en'] as const) {
      expect(CATALOG[lang].contrib['me.position.lead']).toContain(`“${CATALOG[lang].contrib['position.keepHere']}”`);
    }
  });
});

describe('words of the review of the position screens (C15 items 40, 41)', () => {
  it('says by the union button that the upazila stays followed', () => {
    expect(CATALOG.bn.contrib['position.union.stays']).toBe('{place} আপনার অনুসরণের তালিকায় থেকে যাবে।');
    expect(CATALOG.en.contrib['position.union.stays']).toBe('{place} stays in what you follow.');
  });

  it('says a blocked account in plain Bangla', () => {
    expect(CATALOG.bn.contrib['position.blocked']).toBe('আপনার অ্যাকাউন্ট বন্ধ করা আছে, তাই অবস্থান ব্যবহার করা যাবে না।');
  });

  it('gives each role its own element in both controls: no role chosen at run time', () => {
    for (const name of ['WhereIAm.tsx', 'HereToggle.tsx']) {
      const src = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
      expect(src, name).not.toMatch(/role=\{/);
    }
  });
});
