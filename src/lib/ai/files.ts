// The files of the session path (docs/AI.md): queue files of fact sheets that agent sessions answer
// on the Claude subscription, at no API cost, and the answer files they write back. Both are JSONL,
// one work per line, under $DESHMAP_EXPORT_DIR/ai/ (outside the repository: the facts are public,
// but exports never go into git).

import { join } from 'node:path';
import { z } from 'zod';
import type { FactSheet } from './facts';
import { AnswerSchema } from './validate';

export function aiDir(): string {
  const base = process.env.DESHMAP_EXPORT_DIR;
  if (!base) throw new Error('DESHMAP_EXPORT_DIR is not set: load the settings first (set -a; . ~/services/deshmap/deshmap.env; set +a)');
  return join(base, 'ai');
}
export const queueDir = () => join(aiDir(), 'queue');
export const answersDir = () => join(aiDir(), 'answers');

const RECORD_ID = /^(?:[TCPLGAEBR]|WN|WC|BN|MC|MN|ER|DL|AP)-[A-Za-z0-9-]{1,40}$/;
const HASH = /^[0-9a-f]{32}$/;

/** One line of a queue file. */
export interface QueueLine {
  record_id: string;
  source_hash: string;
  reason: 'tender_open' | 'request';
  facts: FactSheet;
}

export const QueueLineSchema = z.object({
  record_id: z.string().regex(RECORD_ID),
  source_hash: z.string().regex(HASH),
  reason: z.enum(['tender_open', 'request']),
  facts: z.record(z.string(), z.unknown()),
});

/** One line of an answer file: the record and hash from the queue line, then the answer itself. */
export const AnswerLineSchema = z.strictObject({
  record_id: z.string().regex(RECORD_ID),
  source_hash: z.string().regex(HASH),
  ...AnswerSchema.shape,
  /** The model that wrote it ("claude-opus-5-5"); else the importer's --model. */
  model: z.string().min(1).max(80).optional(),
});
export type AnswerLine = z.infer<typeof AnswerLineSchema>;

/** Splits a JSONL text into parsed lines; a line that is not JSON comes back as an error. */
export function parseJsonl(text: string): { line: number; value?: unknown; error?: string }[] {
  const out: { line: number; value?: unknown; error?: string }[] = [];
  text.split('\n').forEach((raw, i) => {
    const t = raw.trim();
    if (!t) return;
    try {
      out.push({ line: i + 1, value: JSON.parse(t) });
    } catch (e) {
      out.push({ line: i + 1, error: `not valid JSON: ${(e as Error).message}` });
    }
  });
  return out;
}

/** "ai-queue-20261209-1405-001.jsonl": sortable, and the answer file takes the same name. */
export function queueFileName(stamp: Date, n: number): string {
  const p = (x: number) => String(x).padStart(2, '0');
  const d = new Date(stamp.getTime() + 6 * 3600_000); // Dhaka clock, as people here read it
  return `ai-queue-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}-${String(n).padStart(3, '0')}.jsonl`;
}
