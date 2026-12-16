// DRY RUN ONLY: writes made-up answer files for queue (and audit) files, so the whole path - export,
// import, decisions, disagreements, audit, gate - can be run without reader sessions. The answers are
// produced by a fixed rule from the hidden facts, not by reading; they measure nothing about agents.
// They carry model "synthetic-dry-run", which pnpm loc:import refuses outside --test-db, and they can
// be written only into a folder other than the real `loc` one.
//
//   pnpm loc:synthetic --dir loc-pilot --candidates loc_pilot.loc_candidate [--disagree 0.12] [--wrong 0.03]
//
// Reader -a: the one possible candidate (kind exact, close name, inside the area) with the first
// reason the checks accept; two or more → ambiguous; none → none. A stretch: the one end meeting a
// higher-class road, else unknown. Reader -b: the same, except a seeded share of items gets another
// answer the checks accept (so there are disagreements to list). Audit files: "right", a seeded share
// "wrong".

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { answersDir, auditDir, parseFileName, parseJsonl, queueDir } from '../src/lib/loc/files.ts';
import { candidateIds, startIsEnd1, type CandidateRow } from '../src/lib/loc/item.ts';
import { getCandidate } from '../src/lib/loc/store.ts';
import { REASONS_FOR, validateAnswer } from '../src/lib/loc/validate.ts';
import { candidatesTable, openDb, run } from './loc-common.ts';

const MODEL = 'synthetic-dry-run';
const share = (s: string) => parseInt(createHash('md5').update(s).digest('hex').slice(0, 8), 16) / 0xffffffff;

/** Every answer the checks would accept for this item in this file, the rule's own first. */
function acceptable(row: CandidateRow, salt: string): { pick: string; reason: string; coarser_place_id?: string }[] {
  const tries: { pick: string; reason: string; coarser_place_id?: string }[] = [];
  if (row.payload.task === 'site') {
    const ids = candidateIds(salt, row.payload.candidates.map((c) => c.feature_id));
    const good = row.payload.candidates.filter((c) => c.type_match === 'exact' && c.s_name >= 0.6 && c.site_ok && c.inside_area && !c.flags.length);
    const first = good.length === 1 ? [ids.get(good[0].feature_id)!] : [];
    const words = good.length >= 2 ? ['ambiguous', 'none'] : ['none', 'ambiguous'];
    for (const pick of [...first, ...words, ...row.payload.candidates.map((c) => ids.get(c.feature_id)!)]) {
      const reasons = pick === 'none' ? REASONS_FOR.none : pick === 'ambiguous' ? REASONS_FOR.ambiguous : REASONS_FOR.candidate;
      for (const reason of reasons) tries.push({ pick, reason });
    }
  } else {
    const startHigher = row.payload.ends.start.joins_higher && !row.payload.ends.end.joins_higher;
    const endHigher = row.payload.ends.end.joins_higher && !row.payload.ends.start.joins_higher;
    const label = (atStart: boolean) => (atStart === startIsEnd1(salt, row.recordId) ? 'end1' : 'end2');
    if (startHigher || endHigher) tries.push({ pick: label(startHigher), reason: 'meets_higher_class_road' });
    tries.push({ pick: 'unknown', reason: 'ends_unclear' });
    for (const atStart of [true, false]) tries.push({ pick: label(atStart), reason: 'end_name_matches' });
  }
  return tries.filter((t) =>
    validateAnswer({ record_id: row.recordId, input_hash: row.inputHash, task: row.task, ...t, model: MODEL }, row, salt).ok);
}

run(async (holder) => {
  const { values } = parseArgs({
    options: {
      dir: { type: 'string' },
      candidates: { type: 'string', default: 'loc_pilot.loc_candidate' },
      disagree: { type: 'string', default: '0.12' },
      wrong: { type: 'string', default: '0.03' },
    },
  });
  if (!values.dir || values.dir === 'loc') throw new Error('--dir must be a dry-run folder (e.g. loc-pilot), never the real loc folder');
  const db = (holder.current = await openDb(true));
  const table = await candidatesTable(db, values.candidates);
  const out = answersDir(values.dir);
  const { mkdir } = await import('node:fs/promises');
  await mkdir(out, { recursive: true });

  for (const [dir, kind] of [[queueDir(values.dir), 'queue'], [auditDir(values.dir), 'audit']] as const) {
    for (const file of (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.jsonl')).sort()) {
      const name = parseFileName(file);
      if (!name || name.file !== kind) continue;
      const lines: string[] = [];
      for (const { value } of parseJsonl(await readFile(join(dir, file), 'utf8'))) {
        const q = value as { record_id: string; input_hash: string; task: 'site' | 'stretch' };
        if (kind === 'audit') {
          const verdict = share(`wrong:${q.record_id}`) < Number(values.wrong) ? 'wrong' : 'right';
          lines.push(JSON.stringify({ record_id: q.record_id, input_hash: q.input_hash, task: q.task, verdict, model: MODEL }));
          continue;
        }
        const row = await getCandidate(db, table, q.record_id, q.input_hash);
        if (!row) continue;
        const ok = acceptable(row, name.label);
        const differ = name.half === 'b' && share(`disagree:${q.record_id}:${row.part}`) < Number(values.disagree);
        const first = ok[0];
        const other = ok.find((t) => t.pick !== first?.pick);
        const a = differ && other ? other : first;
        if (a) lines.push(JSON.stringify({ record_id: q.record_id, input_hash: q.input_hash, task: q.task, pick: a.pick, reason: a.reason, note: '', model: MODEL }));
      }
      await writeFile(join(out, file), `${lines.join('\n')}\n`, 'utf8');
      console.log(`${file}: ${lines.length} synthetic lines`);
    }
  }
});
