// Where photo files live: $DESHMAP_DATA_DIR/uploads/<2 chars>/<32 random chars>.webp (and
// `.t.webp`, the small copy). Names are random and unrelated to the public media id, so the folder
// says nothing about whose photo is whose, and nothing a visitor sends ever becomes a path.

import 'server-only';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const STORED_NAME = /^[A-Za-z0-9_-]{2}\/[A-Za-z0-9_-]{32}$/;

export type PhotoVariant = 'full' | 'thumb';

export function uploadsDir(env: Record<string, string | undefined> = process.env): string {
  const base = env.DESHMAP_DATA_DIR;
  if (!base) throw new Error('DESHMAP_DATA_DIR is not set (see .env.example)');
  return join(base, 'uploads');
}

/** A new random file name: "<shard>/<name>" (24 random bytes; the shard keeps folders small). */
export function newStoredName(): string {
  const name = randomBytes(24).toString('base64url');
  return `${name.slice(0, 2)}/${name}`;
}

export function isStoredName(value: string): boolean {
  return STORED_NAME.test(value);
}

function pathOf(stored: string, variant: PhotoVariant, dir: string): string {
  if (!isStoredName(stored)) throw new Error('not a stored photo name');
  return join(dir, `${stored}${variant === 'thumb' ? '.t' : ''}.webp`);
}

export async function writePhotoFiles(stored: string, full: Buffer, thumb: Buffer, dir = uploadsDir()): Promise<void> {
  const [shard] = stored.split('/');
  await mkdir(join(dir, shard), { recursive: true, mode: 0o750 });
  // 'wx': never overwrite. Two uploads cannot draw the same 192-bit name, but if they did, fail.
  await writeFile(pathOf(stored, 'full', dir), full, { flag: 'wx', mode: 0o640 });
  await writeFile(pathOf(stored, 'thumb', dir), thumb, { flag: 'wx', mode: 0o640 });
}

/** The file's bytes, or null when it is gone (purged, or never written). */
export async function readPhotoFile(stored: string, variant: PhotoVariant, dir = uploadsDir()): Promise<Buffer | null> {
  try {
    return await readFile(pathOf(stored, variant, dir));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

export async function deletePhotoFiles(stored: string, dir = uploadsDir()): Promise<void> {
  await Promise.all([rm(pathOf(stored, 'full', dir), { force: true }), rm(pathOf(stored, 'thumb', dir), { force: true })]);
}
