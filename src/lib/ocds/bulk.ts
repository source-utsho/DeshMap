// The nightly bulk download (scripts/export-ocds.ts writes it, /data/download serves it, /data and
// /api/v1 describe it): one gzipped JSON Lines file of OCDS releases, one release per line, in
// $DESHMAP_EXPORT_DIR/public, with a manifest beside it. Node only (reads files).

import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

export const BULK_FILE = 'deshmap-ocds-releases.jsonl.gz';
export const MANIFEST_FILE = 'manifest.json';

export interface BulkFile {
  /** The file's name in the public folder. */
  name: string;
  kind: 'ocds-releases';
  /** Gzipped JSON Lines: one OCDS release per line. */
  format: 'application/x-ndjson+gzip';
  bytes: number;
  /** Of the gzipped file, as downloaded. */
  sha256: string;
  releases: number;
  /** When the data it was made from was built (`pub.build_info.built_at`). */
  dataBuiltAt: string;
  /** When the file was written. */
  createdAt: string;
  /** How long writing it took, seconds. */
  seconds: number;
  ocdsVersion: '1.1';
  extensions: string[];
  license: string;
  /** Releases checked against the OCDS schema while writing, and how many failed (0, or the file is not published). */
  validated: number;
  invalid: number;
}

export interface BulkManifest {
  files: BulkFile[];
}

/** `$DESHMAP_EXPORT_DIR/public`, or null when the export folder is not configured. */
export function publicDir(env: Record<string, string | undefined> = process.env): string | null {
  const base = env.DESHMAP_EXPORT_DIR?.trim();
  return base ? join(base, 'public') : null;
}

/** The manifest, or null when there is none yet (or it cannot be read). */
export async function readManifest(dir: string | null = publicDir()): Promise<BulkManifest | null> {
  if (!dir) return null;
  try {
    const parsed = JSON.parse(await readFile(join(dir, MANIFEST_FILE), 'utf8')) as BulkManifest;
    return Array.isArray(parsed?.files) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The OCDS bulk file, if it exists and matches its manifest entry. Only a name the manifest lists
 * is ever opened, so nothing else in the export folder (the private warehouse copies) can be served.
 */
export async function latestBulkFile(dir: string | null = publicDir()): Promise<{ file: BulkFile; path: string; mtime: Date } | null> {
  const manifest = await readManifest(dir);
  const file = manifest?.files.find((f) => f.kind === 'ocds-releases' && f.name === BULK_FILE);
  if (!dir || !file) return null;
  const path = join(dir, file.name);
  try {
    const s = await stat(path);
    if (!s.isFile() || s.size !== file.bytes) return null;
    return { file, path, mtime: s.mtime };
  } catch {
    return null;
  }
}

/** "deshmap-ocds-releases-2026-12-09.jsonl.gz": the name a download is saved under (the data's date). */
export function downloadName(file: Pick<BulkFile, 'dataBuiltAt'>): string {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(file.dataBuiltAt)?.[0];
  return day ? `deshmap-ocds-releases-${day}.jsonl.gz` : BULK_FILE;
}

/**
 * Reads an HTTP Range header for a file of `size` bytes: one range only (what download managers and
 * resumed downloads send). Null = serve the whole file; 'unsatisfiable' = answer 416.
 */
export function parseRange(header: string | null, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (suffix === 0) return 'unsatisfiable';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

/** Whole bulk files one address may take a day, however they are cut into ranges. */
export const BULK_FILES_PER_DAY = 3;
const KB = 1024;

/**
 * The day's allowance in kilobytes for one address, and what a range costs (never nothing): two
 * halves cost a whole file (review round 2, 9 Dec 2026: a limit on "more than half the file" let
 * two halves at a time through, about 100 copies a day).
 */
export function bulkAllowance(fileBytes: number, start: number, end: number): { limitKb: number; costKb: number } {
  // Kilobytes (the counter is a 32-bit integer); a little room for each range's rounding up.
  return { limitKb: Math.ceil((BULK_FILES_PER_DAY * fileBytes) / KB) + 1024, costKb: Math.max(1, Math.ceil((end - start + 1) / KB)) };
}
