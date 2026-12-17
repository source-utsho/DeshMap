// Agent-session path, step 1 (docs/LOCATE.md, method 7): writes the unclear cases step 36 left in
// pub.loc_candidate as queue files, every item twice: an -a and a -b file of the same name, each with
// its own candidate ids and order (drawn from the file name), for two separate reader sessions.
//
//   pnpm loc:export --task site|multi|stretch [--limit 200] [--per-file 20] [--include-pending]
//   pnpm loc:export --task site --test-db --candidates loc_pilot.loc_candidate --dir loc-pilot   # dry run
//
// --limit counts works (a multi-site work brings all its parts). Items with two readers' answers on
// their current hash are done; items waiting in a queue file younger than 7 days are left out unless
// --include-pending.

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { claimFiles, parseJsonl, queueDir, queueFileName } from '../src/lib/loc/files.ts';
import { renderItem, type QueueKind, type QueueLine } from '../src/lib/loc/item.ts';
import { isBacktestTable, listCandidates } from '../src/lib/loc/store.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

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
      if (v?.record_id && v.input_hash) out.add(`${v.record_id} ${v.input_hash}`);
    }
  }
  return out;
}

run(async (holder) => {
  const { values } = parseArgs({
    options: {
      ...COMMON_OPTIONS,
      task: { type: 'string' },
      limit: { type: 'string', default: '200' },
      'per-file': { type: 'string', default: '20' },
      'include-pending': { type: 'boolean', default: false },
    },
  });
  const kind = values.task as QueueKind;
  if (!['site', 'multi', 'stretch'].includes(kind)) throw new Error('--task is site, multi or stretch');
  const limit = Number(values.limit);
  const perFile = Number(values['per-file']);
  if (!(limit > 0) || !(perFile > 0)) throw new Error('--limit and --per-file must be positive numbers');

  const db = (holder.current = await openDb(values['test-db']));
  const table = await candidatesTable(db, values.candidates);
  const dir = queueDir(values.dir);
  await mkdir(dir, { recursive: true });
  const skip = values['include-pending'] ? new Set<string>() : await pendingPairs(dir);

  // a back-test item is left out when any longer decimal is left after masking (review of L4-c)
  const backtest = await isBacktestTable(db, table);
  const items = await listCandidates(db, table, kind, limit, skip);
  // keep a work's parts in one file pair, so both readers of a part see the same work's other parts' files
  const groups: (typeof items)[] = [];
  for (const it of items) {
    const last = groups.at(-1);
    if (last && last[0].recordId === it.recordId) last.push(it);
    else groups.push([it]);
  }
  const stamp = new Date();
  const written: string[] = [];
  let refused = 0;
  let n = 0;
  for (let i = 0; i < groups.length; ) {
    const chunk: typeof items = [];
    while (i < groups.length && (chunk.length === 0 || chunk.length + groups[i].length <= perFile)) chunk.push(...groups[i++]);
    // the pair's number: the next one free (another export in the same minute has the earlier ones)
    const claimed = await claimFiles(dir, (k) => [queueFileName(kind, stamp, k, 'a'), queueFileName(kind, stamp, k, 'b')], n + 1);
    n = claimed.n;
    for (const [h, half] of (['a', 'b'] as const).entries()) {
      const name = claimed.names[h];
      const lines: string[] = [];
      for (const it of chunk) {
        try {
          lines.push(JSON.stringify(renderItem(it, name.replace(/\.jsonl$/, ''), { backtest })));
        } catch (e) {
          if (half === 'a') {
            refused++;
            console.log(`  left out ${it.recordId}: ${(e as Error).message}`);
          }
        }
      }
      await writeFile(join(dir, name), `${lines.join('\n')}\n`, 'utf8');
      written.push(`${name} (${lines.length})`);
    }
  }
  const works = new Set(items.map((i) => i.recordId)).size;
  console.log(`${table}: ${items.length} ${kind} items (${works} works), ${refused} left out; items already waiting in a queue file younger than 7 days are not written again`);
  console.log(written.length ? `wrote to ${dir}:\n  ${written.join('\n  ')}` : 'nothing to write');
});
