// The age of the last good backup (deploy/backup.sh), for /admin and the worker's housekeeping log
// (docs/ARCHITECTURE.md "Backups and restore"). backup.sh renames a night's folder to its date only
// after every check passed and writes manifest.json last, so the newest dated folder with a manifest
// is the last good backup; nothing here trusts a folder that is still being built.

import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

/** The backup runs nightly at 05:50; a day plus two hours of slack for a slow run or a late catch-up. */
export const BACKUP_STALE_HOURS = 26;

const DAY_FOLDER = /^\d{4}-\d{2}-\d{2}$/;

const manifestSchema = z.object({
  finished_at: z.string().refine((v) => !Number.isNaN(Date.parse(v))),
  app: z.object({ rows: z.number().int().nonnegative() }).optional(),
  uploads: z.object({ files: z.number().int().nonnegative() }).optional(),
});

export interface GoodBackup {
  /** The folder's name, the server's date of the night ("2026-12-20"). */
  day: string;
  finishedAt: Date;
  /** What it holds; null for a backup made before manifests (20 Dec 2026). */
  rows: number | null;
  files: number | null;
}

export type BackupHealth =
  | { state: 'ok'; backup: GoodBackup; ageHours: number }
  | { state: 'stale'; backup: GoodBackup; ageHours: number }
  | { state: 'missing' };

export function backupDir(env: Record<string, string | undefined> = process.env): string {
  return env.DESHMAP_BACKUP_DIR || join(homedir(), 'backups', 'deshmap');
}

/** The newest good backup in `dir`, or null when there is none (or no folder at all). */
export async function lastGoodBackup(dir = backupDir()): Promise<GoodBackup | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  for (const day of names.filter((n) => DAY_FOLDER.test(n)).sort().reverse()) {
    const found = await readBackup(join(dir, day), day);
    if (found) return found;
  }
  return null;
}

async function readBackup(folder: string, day: string): Promise<GoodBackup | null> {
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8')));
    if (!parsed.success) return null;
    const m = parsed.data;
    return { day, finishedAt: new Date(m.finished_at), rows: m.app?.rows ?? null, files: m.uploads?.files ?? null };
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  // Before manifests, the script wrote SHA256SUMS only after both readbacks had passed.
  try {
    return { day, finishedAt: (await stat(join(folder, 'SHA256SUMS'))).mtime, rows: null, files: null };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Whether the last good backup is recent enough: older than BACKUP_STALE_HOURS (or none) is a problem. */
export function backupHealth(backup: GoodBackup | null, now: Date): BackupHealth {
  if (!backup) return { state: 'missing' };
  const ageHours = Math.max(0, (now.getTime() - backup.finishedAt.getTime()) / 3_600_000);
  return { state: ageHours > BACKUP_STALE_HOURS ? 'stale' : 'ok', backup, ageHours };
}

/** One line for the worker's log: "backup ok, 14.2 h old" / "BACKUP STALE: …" / "BACKUP MISSING: …". */
export function backupLogLine(health: BackupHealth): string {
  if (health.state === 'missing') return 'BACKUP MISSING: no good backup found';
  const age = `${health.ageHours.toFixed(1)} h old (${health.backup.day})`;
  return health.state === 'ok' ? `backup ok, ${age}` : `BACKUP STALE: the last good backup is ${age}`;
}
