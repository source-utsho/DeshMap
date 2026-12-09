// Session path, step 1 (docs/AI.md): writes the works that need a plain explanation as JSONL queue
// files of fact sheets, N per file, to $DESHMAP_EXPORT_DIR/ai/queue/. An agent session answers each
// file following docs/AI.md; scripts/ai-import.ts checks and loads the answers. No API cost.
//
//   pnpm ai:export [--limit 200] [--per-file 20] [--only tender_open|request] [--include-pending]
//   pnpm ai:export --id C-485289 [--id T-…]      # these works only (any stage), when they have no text
//
// Works already waiting in a queue file younger than 7 days are left out, so two sessions never
// write the same work twice; --include-pending exports them again.

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { sql } from '../src/lib/db/index.ts';
import { canonicalJson } from '../src/lib/ai/facts.ts';
import { parseJsonl, queueDir, queueFileName, type QueueLine } from '../src/lib/ai/files.ts';
import { buildQueue, sheetFor, type QueueResult } from '../src/lib/ai/queue.ts';
import { findAiText } from '../src/lib/ai/store.ts';

const PENDING_DAYS = 7;

async function pendingPairs(dir: string): Promise<Set<string>> {
  const out = new Set<string>();
  let files: string[] = [];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return out;
  }
  for (const f of files) {
    const path = join(dir, f);
    if (Date.now() - (await stat(path)).mtimeMs > PENDING_DAYS * 86_400_000) continue;
    for (const { value } of parseJsonl(await readFile(path, 'utf8'))) {
      const v = value as Partial<QueueLine> | undefined;
      if (v?.record_id && v.source_hash) out.add(`${v.record_id} ${v.source_hash}`);
    }
  }
  return out;
}

/** The works asked for by id, as a queue (reason "request"), leaving out those that have a text. */
async function chosen(ids: string[]): Promise<QueueResult> {
  const result: QueueResult = { items: [], scanned: { tender_open: 0, request: 0 }, done: 0, skipped: 0, givenUp: 0 };
  for (const id of ids) {
    const s = await sheetFor(id);
    if (!s) {
      console.log(`${id}: not in pub`);
      continue;
    }
    result.scanned.request++;
    if (await findAiText(s.work.records.map((r) => r.recordId), s.sourceHash)) {
      result.done++;
      continue;
    }
    result.items.push({ recordId: s.work.recordId, sourceHash: s.sourceHash, sheet: s.sheet, reason: 'request' });
  }
  return result;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      limit: { type: 'string', default: '200' },
      'per-file': { type: 'string', default: '20' },
      only: { type: 'string' },
      'include-pending': { type: 'boolean', default: false },
      id: { type: 'string', multiple: true },
    },
  });
  const limit = Number(values.limit);
  const perFile = Number(values['per-file']);
  if (!(limit > 0) || !(perFile > 0)) throw new Error('--limit and --per-file must be positive numbers');
  const only = values.only === 'tender_open' || values.only === 'request' ? values.only : undefined;
  if (values.only && !only) throw new Error('--only is tender_open or request');

  const dir = queueDir();
  await mkdir(dir, { recursive: true });
  const skip = values['include-pending'] ? new Set<string>() : await pendingPairs(dir);

  const started = Date.now();
  const queue = values.id?.length ? await chosen(values.id) : await buildQueue({ limit, only, skip });
  const stamp = new Date();
  const written: string[] = [];
  for (let i = 0; i < queue.items.length; i += perFile) {
    const lines = queue.items.slice(i, i + perFile).map((item) => {
      const line: QueueLine = { record_id: item.recordId, source_hash: item.sourceHash, reason: item.reason, facts: item.sheet };
      return canonicalJson(line);
    });
    const name = queueFileName(stamp, written.length + 1);
    await writeFile(join(dir, name), `${lines.join('\n')}\n`, 'utf8');
    written.push(`${name} (${lines.length})`);
  }

  const byReason = queue.items.reduce<Record<string, number>>((acc, i) => ((acc[i.reason] = (acc[i.reason] ?? 0) + 1), acc), {});
  console.log(`queue: ${queue.items.length} works (${Object.entries(byReason).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})`);
  console.log(`looked at: ${queue.scanned.tender_open} open tenders, ${queue.scanned.request} visitor requests; already written ${queue.done}, waiting in a queue file ${queue.skipped}, given up after failed answers ${queue.givenUp}`);
  console.log(written.length ? `wrote to ${dir}:\n  ${written.join('\n  ')}` : 'nothing to write');
  console.log(`took ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main()
  .then(() => sql.end())
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
