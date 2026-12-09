import { describe, expect, it } from 'vitest';
import {
  ANNOTATION_KEYWORDS,
  isDateTime,
  isUri,
  mergePatch,
  PACKAGE_SCHEMA,
  RELEASE_SCHEMA,
  validateAgainst,
  validateRelease,
  validateReleasePackage,
  VALIDATION_KEYWORDS,
} from './validate';

type Node = Record<string, unknown>;

/** Every keyword used at a schema position (not property names), with where it was found. */
function keywordsOf(schema: Node, path = '#', out = new Map<string, string>()): Map<string, string> {
  for (const [key, value] of Object.entries(schema)) {
    if (!out.has(key)) out.set(key, path);
    if ((key === 'properties' || key === 'patternProperties' || key === 'definitions') && value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value as Node)) keywordsOf(child as Node, `${path}/${key}/${name}`, out);
    } else if (key === 'items' && value && typeof value === 'object' && !Array.isArray(value)) {
      keywordsOf(value as Node, `${path}/items`, out);
    }
  }
  return out;
}

const minimal = { ocid: 'ocds-deshmap-P-1', id: 'P-1-abc', date: '2026-12-09T00:00:00+06:00', tag: ['planning'], initiationType: 'tender' };

describe('the vendored schemas', () => {
  it('use no keyword this checker does not implement', () => {
    const known = new Set<string>([...VALIDATION_KEYWORDS, ...ANNOTATION_KEYWORDS]);
    for (const schema of [RELEASE_SCHEMA, PACKAGE_SCHEMA]) {
      const unknown = [...keywordsOf(schema as Node)].filter(([key]) => !known.has(key));
      expect(unknown).toEqual([]);
    }
  });

  it('carry the Location extension merged into Item', () => {
    const defs = (RELEASE_SCHEMA as Node).definitions as Record<string, Node>;
    expect(Object.keys(defs.Item.properties as Node)).toEqual(expect.arrayContaining(['id', 'deliveryLocation', 'deliveryAddress']));
    expect(defs.Location).toBeDefined();
  });
});

describe('mergePatch (RFC 7386)', () => {
  it('merges objects, replaces the rest and deletes on null', () => {
    expect(mergePatch({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 4, d: null }, e: [1] })).toEqual({ a: 1, b: { c: 4 }, e: [1] });
    expect(mergePatch({ a: [1, 2] }, { a: [3] })).toEqual({ a: [3] });
  });
});

describe('formats', () => {
  it('reads RFC 3339 date-times only', () => {
    expect(isDateTime('2026-12-09T00:00:00+06:00')).toBe(true);
    expect(isDateTime('2026-12-09T10:20:30.123Z')).toBe(true);
    expect(isDateTime('2026-12-09')).toBe(false);
    expect(isDateTime('2026-12-09T00:00:00')).toBe(false);
    expect(isDateTime('2026-02-31T00:00:00Z')).toBe(false);
  });

  it('reads absolute URIs only', () => {
    expect(isUri('https://www.eprocure.gov.bd/resources/common/ViewTender.jsp?id=1')).toBe(true);
    expect(isUri('/api/v1/places/U-166')).toBe(false);
    expect(isUri('https://example.org/a b')).toBe(false);
  });
});

describe('validateRelease', () => {
  it('accepts a minimal release and names what a broken one lacks', () => {
    expect(validateRelease(minimal)).toEqual([]);
    const { ocid: _o, ...noOcid } = minimal;
    void _o;
    expect(validateRelease(noOcid)).toEqual([{ path: '/', message: 'must have "ocid"' }]);
  });

  it('checks closed codelists, types, formats and nested references', () => {
    const errors = validateRelease({
      ...minimal,
      tag: ['planning', 'nonsense'],
      date: '2026-12-09',
      tender: { id: 'T-1', status: 'open', value: { amount: '12', currency: 'BDT' }, items: [{ description: 'no id' }] },
    });
    const paths = errors.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['/tag/1', '/date', '/tender/status', '/tender/value/amount', '/tender/items/0']));
  });

  it('checks the Location extension: geometry type and gazetteer identifiers', () => {
    const release = (loc: unknown) => ({ ...minimal, tender: { id: 'T-1', items: [{ id: '1', deliveryLocation: loc }] } });
    expect(validateRelease(release({ geometry: { type: 'Point', coordinates: [90.4, 23.8] }, gazetteer: { scheme: 'DESHMAP', identifiers: ['U-166'] } }))).toEqual([]);
    expect(validateRelease(release({ geometry: { type: 'Circle', coordinates: [90.4, 23.8] } })).map((e) => e.path)).toEqual(['/tender/items/0/deliveryLocation/geometry/type']);
    expect(validateRelease(release({ gazetteer: { scheme: 'DESHMAP', identifiers: [166] } })).map((e) => e.path)).toEqual(['/tender/items/0/deliveryLocation/gazetteer/identifiers/0']);
  });

  it('accepts language variants of text fields and checks them', () => {
    expect(validateRelease({ ...minimal, tender: { id: 'T-1', title: 'Road', title_bn: 'রাস্তা' } })).toEqual([]);
    expect(validateRelease({ ...minimal, tender: { id: 'T-1', title_bn: 5 } }).map((e) => e.path)).toEqual(['/tender/title_bn']);
  });

  it('refuses repeated array items where the schema wants them unique', () => {
    const party = { id: 'office-1', name: 'Office' };
    expect(validateRelease({ ...minimal, parties: [party, party] }).map((e) => e.message)).toEqual(['item 1 repeats an earlier item']);
  });
});

describe('validateReleasePackage', () => {
  const pkg = {
    uri: 'https://deshmap.example/api/v1/ocds/releases',
    version: '1.1',
    publishedDate: '2026-12-09T02:57:34Z',
    publisher: { name: 'DeshMap' },
    releases: [minimal],
  };

  it('accepts a package and checks every release in it against the release schema', () => {
    expect(validateReleasePackage(pkg)).toEqual([]);
    expect(validateReleasePackage({ ...pkg, releases: [{ ...minimal, initiationType: 'auction' }] }).map((e) => e.path)).toEqual(['/releases/0/initiationType']);
  });

  it('needs the package fields, a major.minor version and at least one release', () => {
    expect(validateReleasePackage({ ...pkg, version: '1.1.5', releases: [] }).map((e) => e.path).sort()).toEqual(['/releases', '/version']);
    const { publisher: _p, ...noPublisher } = pkg;
    void _p;
    expect(validateReleasePackage(noPublisher)).toEqual([{ path: '/', message: 'must have "publisher"' }]);
  });

  it('is plain JSON Schema: a schema with a keyword it does not know is refused loudly', () => {
    expect(() => validateAgainst('x', { format: 'email' })).toThrow(/not implemented/);
  });
});
