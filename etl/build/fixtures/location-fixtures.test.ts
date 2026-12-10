// The location engine's hand-labelled fixtures (docs/LOCATE.md "Fixtures") are ground truth for the
// parsers of methods 0, 3 and 4. This keeps their shape honest: the counts the docs quote, one row per
// line with every column, labels from the documented vocabularies, and a hold-out that shares no
// record or title with the set the rules are tuned on.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Row = Record<string, string>;

function read(name: string): { header: string[]; rows: Row[]; comments: string[] } {
  const text = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
  const lines = text.split('\n').filter((l) => l !== '');
  const comments = lines.filter((l) => l.startsWith('#'));
  const [head, ...body] = lines.filter((l) => !l.startsWith('#'));
  const header = head.split('\t');
  const rows = body.map((line, i) => {
    const cells = line.split('\t');
    expect(cells.length, `${name} row ${i + 1}`).toBe(header.length);
    return Object.fromEntries(header.map((h, j) => [h, cells[j]]));
  });
  return { header, rows, comments };
}

const RECORD_ID = /^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$/;
const INST_TYPES = new Set([
  'school_primary', 'school_secondary', 'school_college', 'school', 'college', 'medical_college', 'madrasa',
  'mosque', 'eidgah', 'temple', 'church', 'market', 'growth_centre', 'ghat', 'uhc', 'hospital', 'fwc',
  'community_clinic', 'up_office', 'upazila_complex', 'govt_office', 'other',
]);

function checkCommon(name: string, rows: Row[], comments: string[], n: number): void {
  expect(rows.length, name).toBe(n);
  expect(rows.map((r) => Number(r.n)), name).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  for (const r of rows) {
    expect(r.record_id, `${name} ${r.n}`).toMatch(RECORD_ID);
    expect(r.title.trim().length, `${name} ${r.n}`).toBeGreaterThan(10);
  }
  expect(new Set(rows.map((r) => r.record_id)).size, `${name}: one row per work`).toBe(n);
  // The seed is said in the header, so the draw can be repeated.
  expect(comments.join('\n'), name).toContain('dm-r2-20261210');
}

describe('site-phrase fixtures', () => {
  const labels = read('site_phrase_labels.tsv');
  const holdout = read('site_phrase_holdout.tsv');

  it('have 300 labelled and 100 held-out titles', () => {
    checkCommon('site_phrase_labels.tsv', labels.rows, labels.comments, 300);
    checkCommon('site_phrase_holdout.tsv', holdout.rows, holdout.comments, 100);
    expect(holdout.comments.join('\n')).toMatch(/Never tune on it/);
  });

  it('share no work and no title between the labels and the hold-out', () => {
    const ids = new Set(labels.rows.map((r) => r.record_id));
    const titles = new Set(labels.rows.map((r) => r.title));
    for (const r of holdout.rows) {
      expect(ids.has(r.record_id), r.record_id).toBe(false);
      expect(titles.has(r.title), r.record_id).toBe(false);
    }
  });

  it('label every row with the documented words, and a site with a phrase that is in its title', () => {
    for (const { rows } of [labels, holdout]) {
      for (const r of rows) {
        expect(['site', 'list', 'road_landmark', 'none'], r.n).toContain(r.label);
        if (r.label === 'site') {
          expect(INST_TYPES.has(r.inst_type), `${r.n} ${r.inst_type}`).toBe(true);
          expect(r.title.toLowerCase(), r.n).toContain(r.inst_name.toLowerCase());
        } else {
          expect([r.inst_name, r.inst_type, r.core, r.village].join(''), r.n).toBe('');
        }
        if (r.ward) expect(r.ward, r.n).toMatch(/^\d{1,2}$/);
      }
    }
  });
});

describe('chainage fixture', () => {
  const { rows, comments } = read('chainage_labels.tsv');
  const FORMS = new Set(['m_range', 'km_plus', 'km_decimal', 'km_ordinal', 'railway_km_post']);

  it('has 150 titles, each chainage a stretch "from-to" or a point, in metres', () => {
    checkCommon('chainage_labels.tsv', rows, comments, 150);
    for (const r of rows) {
      for (const f of r.form.split('+')) expect(FORMS.has(f), `${r.n} ${r.form}`).toBe(true);
      if (r.form === 'railway_km_post') {
        expect(r.chainage_m, r.n).toBe('');
        continue;
      }
      expect(r.chainage_m, r.n).not.toBe('');
      for (const part of r.chainage_m.split(';')) {
        expect(part, r.n).toMatch(/^\d+(-\d+)?$/);
        const [from, to] = part.split('-').map(Number);
        if (to !== undefined) expect(from, `${r.n} ${part}`).toBeLessThanOrEqual(to);
      }
    }
  });
});

describe('typed-coordinate fixture', () => {
  const { rows, comments } = read('typed_gps_labels.tsv');

  const nums = (v: string) => (v === '' ? [] : v.split(';').map(Number));

  it('has 113 titles whose pairs are as many as the row says, in or out of Bangladesh as labelled', () => {
    // 1-100 the seeded draw; 101-113 the broken-decimal forms added after the independent check
    checkCommon('typed_gps_labels.tsv', rows, comments, 113);
    for (const r of rows) {
      const lat = nums(r.lat);
      const lon = nums(r.lon);
      expect(lat.length, r.n).toBe(Number(r.n_pairs));
      expect(lon.length, r.n).toBe(lat.length);
      const inside = lat.length > 0 && lat.every((a, i) => a >= 20.5 && a <= 26.7 && lon[i] >= 88.0 && lon[i] <= 92.7);
      expect(r.in_bd, r.n).toBe(inside ? 'yes' : 'no');
    }
  });

  it('writes each decimal pair as the title types it (DMS converted)', () => {
    for (const r of rows) {
      if (r.form === 'dms') continue;
      // One title types a space after the point ("90. 988044"); compare without spaces.
      const title = r.title.replace(/\s+/g, '');
      for (const v of [...r.lat.split(';'), ...r.lon.split(';')].filter(Boolean)) expect(title, `${r.n} ${v}`).toContain(v);
    }
  });

  it('refuses every title broken inside its decimals (n_pairs 0)', () => {
    const broken = rows.filter((r) => r.form === 'broken_decimals');
    expect(broken.length).toBe(11);
    for (const r of broken) {
      expect(r.n_pairs, r.n).toBe('0');
      expect(r.title, r.n).toMatch(/\d\.\d+(\s+\d{2,}|\.\d)/);
    }
  });
});
