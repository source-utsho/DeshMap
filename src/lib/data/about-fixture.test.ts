import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aboutFixture, aboutFixturePath, type AboutFixtureRow } from './about-fixture';

const row: AboutFixtureRow = { workId: '1', part: 0, nParts: 1, list: 'osm', licence: 'ODbL-1.0', lon: 90, lat: 23, feature: { name_en: 'Made-up School' } };
let dir: string;
let file: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'about-fixture-'));
  file = join(dir, 'about.json');
  await writeFile(file, JSON.stringify([row]));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('the e2e fixture of "about here" markers', () => {
  it('is dead in a production build without DESHMAP_E2E=1, though the file is there', async () => {
    for (const e2e of [undefined, '', '0', 'true', 'on', '11']) {
      const env = { NODE_ENV: 'production', DESHMAP_E2E: e2e, E2E_ABOUT_FIXTURE: file, DESHMAP_ABOUT_HERE: 'on' };
      expect(aboutFixturePath(env), String(e2e)).toBeNull();
      expect(await aboutFixture(env), String(e2e)).toBeNull();
    }
  });

  it('is dead without DESHMAP_E2E=1 in any other build too', async () => {
    expect(await aboutFixture({ NODE_ENV: 'development', E2E_ABOUT_FIXTURE: file })).toBeNull();
    expect(await aboutFixture({ E2E_ABOUT_FIXTURE: file })).toBeNull();
  });

  it('needs an absolute path', () => {
    expect(aboutFixturePath({ DESHMAP_E2E: '1' })).toBeNull();
    expect(aboutFixturePath({ DESHMAP_E2E: '1', E2E_ABOUT_FIXTURE: 'about.json' })).toBeNull();
  });

  it('gives the file’s rows on the e2e server, and a mark that follows its content', async () => {
    const env = { NODE_ENV: 'production', DESHMAP_E2E: '1', E2E_ABOUT_FIXTURE: file };
    const first = await aboutFixture(env);
    expect(first?.rows).toEqual([row]);
    const other = join(dir, 'other.json');
    await writeFile(other, JSON.stringify([{ ...row, part: 1 }]));
    expect((await aboutFixture({ ...env, E2E_ABOUT_FIXTURE: other }))?.hash).not.toBe(first?.hash);
  });

  it('has no rows before the file is written, and refuses a broken one', async () => {
    const env = { DESHMAP_E2E: '1', E2E_ABOUT_FIXTURE: join(dir, 'none.json') };
    expect(await aboutFixture(env)).toEqual({ rows: [], hash: 'none' });
    const broken = join(dir, 'broken.json');
    await writeFile(broken, JSON.stringify([{ ...row, workId: 'C-1' }]));
    await expect(aboutFixture({ ...env, E2E_ABOUT_FIXTURE: broken })).rejects.toThrow();
  });
});
