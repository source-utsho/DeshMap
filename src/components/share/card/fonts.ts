// The fonts of the share card: the same files the site serves (src/app/fonts), decoded from WOFF2
// to TrueType once per process (./woff2.ts) and handed to sharp, whose fontconfig keeps them for
// the life of the process. The decoded files live in the OS temp directory, named by a hash of
// their source, so a changed font file is decoded again.

import 'server-only';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { woff2ToSfnt } from './woff2';

const SOURCES = {
  bn: 'NotoSansBengali-bengali-wght.woff2',
  latin: 'Inter-latin-wght.woff2',
} as const;

/** The family names inside those files, as Pango asks for them. */
export const FAMILIES = { bn: 'Noto Sans Bengali', latin: 'Inter' } as const;

export type CardFonts = Record<keyof typeof SOURCES, string>;

let ready: Promise<CardFonts> | null = null;

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function load(): Promise<CardFonts> {
  const dir = path.join(tmpdir(), 'deshmap-card-fonts');
  await mkdir(dir, { recursive: true });
  const out = {} as CardFonts;
  for (const [key, name] of Object.entries(SOURCES) as [keyof typeof SOURCES, string][]) {
    // `pnpm start` runs in the app's folder (deploy/units/deshmap-web.service), as does `next dev`.
    const woff2 = await readFile(path.join(process.cwd(), 'src', 'app', 'fonts', name));
    const hash = createHash('sha256').update(woff2).digest('hex').slice(0, 16);
    const ttf = path.join(dir, `${key}-${hash}.ttf`);
    if (!(await exists(ttf))) {
      // Written aside and renamed, so a second process never reads half a file.
      const part = `${ttf}.${process.pid}.part`;
      await writeFile(part, woff2ToSfnt(woff2));
      await rename(part, ttf);
    }
    out[key] = ttf;
  }
  // The first text drawn with a font file registers it with fontconfig.
  for (const file of Object.values(out)) await sharp({ text: { text: '.', fontfile: file, font: 'sans 8' } }).png().toBuffer();
  return out;
}

export function cardFonts(): Promise<CardFonts> {
  if (!ready) {
    ready = load();
    ready.catch(() => {
      ready = null;
    });
  }
  return ready;
}
