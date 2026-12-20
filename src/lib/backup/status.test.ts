import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BACKUP_STALE_HOURS, backupDir, backupHealth, backupLogLine, lastGoodBackup, type GoodBackup } from './status';

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

async function stage(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'deshmap-backups-'));
  dirs.push(dir);
  return dir;
}

async function night(dir: string, day: string, files: Record<string, string>): Promise<string> {
  const folder = join(dir, day);
  await mkdir(folder, { recursive: true });
  for (const [name, body] of Object.entries(files)) await writeFile(join(folder, name), body);
  return folder;
}

const manifest = (finishedAt: string, rows = 6252, files = 12) =>
  JSON.stringify({ version: 1, stamp: finishedAt.slice(0, 10), finished_at: finishedAt, app: { rows, tables: {} }, uploads: { files, bytes: 1 } });

describe('lastGoodBackup', () => {
  it('reads the newest dated folder with a manifest', async () => {
    const dir = await stage();
    await night(dir, '2026-12-19', { 'manifest.json': manifest('2026-12-19T05:50:14+06:00', 10, 1) });
    await night(dir, '2026-12-20', { 'manifest.json': manifest('2026-12-20T05:50:01+06:00') });
    expect(await lastGoodBackup(dir)).toEqual({ day: '2026-12-20', finishedAt: new Date('2026-12-19T23:50:01Z'), rows: 6252, files: 12 });
  });

  it('never counts a run still being built or another folder', async () => {
    const dir = await stage();
    await night(dir, '2026-12-19', { 'manifest.json': manifest('2026-12-19T05:50:14+06:00') });
    await night(dir, '.partial-2026-12-20', { 'manifest.json': manifest('2026-12-20T05:50:01+06:00') });
    await night(dir, 'logs', { 'manifest.json': manifest('2026-12-21T05:50:01+06:00') });
    expect((await lastGoodBackup(dir))?.day).toBe('2026-12-19');
  });

  it('skips a broken manifest and falls back to an older good night', async () => {
    const dir = await stage();
    await night(dir, '2026-12-19', { 'manifest.json': manifest('2026-12-19T05:50:14+06:00') });
    await night(dir, '2026-12-20', { 'manifest.json': '{"finished_at": "not a date"}' });
    await night(dir, '2026-12-21', { 'manifest.json': '{ cut off' });
    await night(dir, '2026-12-22', {});
    expect((await lastGoodBackup(dir))?.day).toBe('2026-12-19');
  });

  it('takes a backup from before manifests by its checksum file', async () => {
    const dir = await stage();
    const folder = await night(dir, '2026-12-18', { SHA256SUMS: 'abc  x.age\n' });
    const when = new Date('2026-12-17T23:50:15Z');
    await utimes(join(folder, 'SHA256SUMS'), when, when);
    expect(await lastGoodBackup(dir)).toEqual({ day: '2026-12-18', finishedAt: when, rows: null, files: null });
  });

  it('is null with no backups or no folder', async () => {
    expect(await lastGoodBackup(await stage())).toBeNull();
    expect(await lastGoodBackup(join(await stage(), 'missing'))).toBeNull();
  });

  it('uses DESHMAP_BACKUP_DIR, else ~/backups/deshmap', () => {
    expect(backupDir({ DESHMAP_BACKUP_DIR: '/srv/b' })).toBe('/srv/b');
    expect(backupDir({})).toMatch(/\/backups\/deshmap$/);
  });
});

describe('backupHealth', () => {
  const backup: GoodBackup = { day: '2026-12-20', finishedAt: new Date('2026-12-19T23:50:00Z'), rows: 1, files: 0 };
  const at = (hours: number) => new Date(backup.finishedAt.getTime() + hours * 3_600_000);

  it('is ok up to a day and two hours old, stale after', () => {
    expect(BACKUP_STALE_HOURS).toBe(26);
    expect(backupHealth(backup, at(14))).toEqual({ state: 'ok', backup, ageHours: 14 });
    expect(backupHealth(backup, at(26)).state).toBe('ok');
    expect(backupHealth(backup, at(26.1)).state).toBe('stale');
    expect(backupHealth(backup, at(72))).toEqual({ state: 'stale', backup, ageHours: 72 });
  });

  it('is missing with no backup, and never negative for a clock behind', () => {
    expect(backupHealth(null, at(0))).toEqual({ state: 'missing' });
    expect(backupHealth(backup, at(-1))).toEqual({ state: 'ok', backup, ageHours: 0 });
  });

  it('says it in one log line, loud when it is a problem', () => {
    expect(backupLogLine(backupHealth(backup, at(14.25)))).toBe('backup ok, 14.3 h old (2026-12-20)');
    expect(backupLogLine(backupHealth(backup, at(50)))).toBe('BACKUP STALE: the last good backup is 50.0 h old (2026-12-20)');
    expect(backupLogLine(backupHealth(null, at(0)))).toBe('BACKUP MISSING: no good backup found');
  });
});
