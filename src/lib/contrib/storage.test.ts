import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { deletePhotoFiles, isStoredName, newStoredName, readPhotoFile, uploadsDir, writePhotoFiles } from './storage';

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

describe('photo storage', () => {
  it('names files at random, in a shard folder, never from anything a visitor sends', () => {
    const a = newStoredName();
    expect(isStoredName(a)).toBe(true);
    expect(a.slice(0, 2)).toBe(a.split('/')[1].slice(0, 2));
    expect(newStoredName()).not.toBe(a);
    for (const bad of ['../etc/passwd', 'ab/../../x', '/abs/path', 'ab/' + 'x'.repeat(31), 'ab\\' + 'x'.repeat(32)]) expect(isStoredName(bad)).toBe(false);
  });

  it('writes both sizes, reads them back, refuses to overwrite, deletes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'deshmap-uploads-'));
    dirs.push(dir);
    const name = newStoredName();
    await writePhotoFiles(name, Buffer.from('full'), Buffer.from('thumb'), dir);
    expect((await readPhotoFile(name, 'full', dir))?.toString()).toBe('full');
    expect((await readPhotoFile(name, 'thumb', dir))?.toString()).toBe('thumb');
    await expect(writePhotoFiles(name, Buffer.from('again'), Buffer.from('again'), dir)).rejects.toThrow();
    expect(await readdir(join(dir, name.slice(0, 2)))).toHaveLength(2);
    await deletePhotoFiles(name, dir);
    expect(await readPhotoFile(name, 'full', dir)).toBeNull();
    await expect(readPhotoFile('../../etc/passwd', 'full', dir)).rejects.toThrow();
  });

  it('lives under DESHMAP_DATA_DIR/uploads', () => {
    expect(uploadsDir({ DESHMAP_DATA_DIR: '/srv/deshmap' })).toBe('/srv/deshmap/uploads');
    expect(() => uploadsDir({})).toThrow();
  });
});
