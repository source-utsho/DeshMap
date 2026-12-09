import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BULK_FILE, BULK_FILES_PER_DAY, bulkAllowance, downloadName, latestBulkFile, MANIFEST_FILE, parseRange, publicDir, readManifest, type BulkFile } from './bulk';

describe('parseRange', () => {
  it('reads one byte range, as resumed downloads send it', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
  });

  it('serves the whole file for what it cannot read, and refuses what lies outside it', () => {
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(parseRange('items=0-1', 100)).toBeNull();
    expect(parseRange('bytes=-', 100)).toBeNull();
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=9-3', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
  });
});

describe('names and folders', () => {
  it('names a download after the day the data was built', () => {
    expect(downloadName({ dataBuiltAt: '2026-12-09T02:57:34.335Z' })).toBe('deshmap-ocds-releases-2026-12-09.jsonl.gz');
    expect(downloadName({ dataBuiltAt: '' })).toBe(BULK_FILE);
  });

  it('serves from the public folder of the export folder only', () => {
    expect(publicDir({ DESHMAP_EXPORT_DIR: '/srv/exports' })).toBe('/srv/exports/public');
    expect(publicDir({})).toBeNull();
  });
});

describe('latestBulkFile', () => {
  let dir: string;
  const entry = (bytes: number): BulkFile => ({
    name: BULK_FILE,
    kind: 'ocds-releases',
    format: 'application/x-ndjson+gzip',
    bytes,
    sha256: 'ab'.repeat(32),
    releases: 2,
    dataBuiltAt: '2026-12-09T02:57:34.335Z',
    createdAt: '2026-12-09T03:10:00.000Z',
    seconds: 1,
    ocdsVersion: '1.1',
    extensions: [],
    license: 'https://creativecommons.org/licenses/by/4.0/',
    validated: 2,
    invalid: 0,
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'deshmap-bulk-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('is nothing until a manifest names a file that is there, whole', async () => {
    expect(await readManifest(dir)).toBeNull();
    expect(await latestBulkFile(dir)).toBeNull();
    await writeFile(join(dir, MANIFEST_FILE), JSON.stringify({ files: [entry(5)] }));
    expect(await latestBulkFile(dir)).toBeNull();
    await writeFile(join(dir, BULK_FILE), 'abc');
    // Half written (or replaced under the manifest): the size does not match.
    expect(await latestBulkFile(dir)).toBeNull();
    await writeFile(join(dir, BULK_FILE), 'abcde');
    expect((await latestBulkFile(dir))?.file.releases).toBe(2);
  });

  it('never opens a file the manifest does not name as the OCDS file', async () => {
    await writeFile(join(dir, MANIFEST_FILE), JSON.stringify({ files: [{ ...entry(5), name: '../current/egp_contracts.csv.gz' }] }));
    expect(await latestBulkFile(dir)).toBeNull();
  });
});

// Review round 2 (9 Dec 2026): ranges of exactly half the file each dodged the "whole file" limit.
describe('bulkAllowance', () => {
  const bytes = 570_857_568;
  it('counts every range by its size, so two halves cost one file', () => {
    const { limitKb } = bulkAllowance(bytes, 0, bytes - 1);
    const half = bulkAllowance(bytes, 0, bytes / 2 - 1).costKb + bulkAllowance(bytes, bytes / 2, bytes - 1).costKb;
    const whole = bulkAllowance(bytes, 0, bytes - 1).costKb;
    expect(half).toBeGreaterThanOrEqual(whole);
    expect(Math.floor(limitKb / half)).toBe(BULK_FILES_PER_DAY);
    expect(Math.floor(limitKb / whole)).toBe(BULK_FILES_PER_DAY);
  });
  it('never lets a range be free', () => {
    expect(bulkAllowance(bytes, 0, 0).costKb).toBe(1);
  });
});
