// The files of the agent-session path (docs/LOCATE.md "Files of the session path"): queue files that
// pnpm loc:export writes (each item twice, an -a and a -b file, for two separate readers), the
// answer files sessions write under the same name, the .rejected.jsonl files pnpm loc:import writes
// back, and the audit files a third session answers. All under $DESHMAP_EXPORT_DIR/loc/ (outside the
// repository). A file's name is its salt (the ids and order in it) and its answers' session label.

import { open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { HASH, RECORD_ID, type QueueKind } from './item';

export { parseJsonl } from '../ai/files';

/** $DESHMAP_EXPORT_DIR/loc, or another folder under it (`loc-pilot` for dry runs, so they never mix with real queues). */
export function locDir(sub = 'loc'): string {
  const base = process.env.DESHMAP_EXPORT_DIR;
  if (!base) throw new Error('DESHMAP_EXPORT_DIR is not set: load the settings first (set -a; . ~/services/deshmap/deshmap.env; set +a)');
  if (!/^loc[a-z0-9-]*$/.test(sub)) throw new Error(`--dir must be loc or loc-<name>; got ${sub}`);
  return join(base, sub);
}
export const queueDir = (sub?: string) => join(locDir(sub), 'queue');
export const answersDir = (sub?: string) => join(locDir(sub), 'answers');
export const auditDir = (sub?: string) => join(locDir(sub), 'audit');

const p2 = (x: number) => String(x).padStart(2, '0');
function dhakaStamp(stamp: Date): string {
  const d = new Date(stamp.getTime() + 6 * 3600_000); // Dhaka clock, as people here read it
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}-${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}`;
}

/** "loc-queue-site-20261211-1405-001-a.jsonl"; the answer file takes the same name. */
export function queueFileName(kind: QueueKind, stamp: Date, n: number, half: 'a' | 'b'): string {
  return `loc-queue-${kind}-${dhakaStamp(stamp)}-${String(n).padStart(3, '0')}-${half}.jsonl`;
}

/** "loc-audit-site-20261211-1405-001.jsonl". */
export function auditFileName(task: 'site' | 'stretch', stamp: Date, n: number): string {
  return `loc-audit-${task}-${dhakaStamp(stamp)}-${String(n).padStart(3, '0')}.jsonl`;
}

const NAME = /^loc-(queue|audit)-(site|multi|stretch)-(\d{8}-\d{4}-\d{3})(?:-(a|b))?\.jsonl$/;

export interface FileName {
  file: 'queue' | 'audit';
  kind: QueueKind;
  /** The salt of the ids and order in the file, and the session label of its answers. */
  label: string;
  /** The two halves of one export share this. */
  pair: string;
  half: 'a' | 'b' | null;
}

export function parseFileName(name: string): FileName | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [, file, kind, stamp, half] = m;
  if ((file === 'queue') !== !!half) return null;
  return { file: file as 'queue' | 'audit', kind: kind as QueueKind, label: name.replace(/\.jsonl$/, ''), pair: `${kind}-${stamp}`, half: (half as 'a' | 'b') ?? null };
}

/**
 * Claims the first free number from `start` on: creates every file `names(n)` gives, empty and
 * exclusively (a file that exists is never overwritten), so two exports or two imports in the same
 * minute get different files (independent check of L4: the second overwrote the first). Returns
 * the number and the names; the caller then writes the files it claimed.
 */
export async function claimFiles(dir: string, names: (n: number) => string[], start = 1): Promise<{ n: number; names: string[] }> {
  for (let n = start; n < start + 1000; n++) {
    const want = names(n);
    const made: string[] = [];
    try {
      for (const f of want) {
        await (await open(join(dir, f), 'wx')).close();
        made.push(f);
      }
      return { n, names: want };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      for (const f of made) await rm(join(dir, f), { force: true });
    }
  }
  throw new Error(`no free file number in ${dir}`);
}

/** One line of an audit answer file. */
export const AuditLineSchema = z.strictObject({
  record_id: z.string().regex(RECORD_ID),
  input_hash: z.string().regex(HASH),
  task: z.enum(['site', 'stretch']),
  verdict: z.enum(['right', 'wrong', 'unsure']),
  note: z.string().max(200).optional(),
  model: z.string().min(1).max(80).optional(),
});
export type AuditLine = z.infer<typeof AuditLineSchema>;

/** Models that only test the pipeline; their answers are refused by a real import (pnpm loc:import without --test-db). */
export const SYNTHETIC_MODEL = /^synthetic\b/;
