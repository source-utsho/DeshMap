// Lists for a person the items whose two readers disagree (docs/LOCATE.md, method 7), with each
// reader's pick shown as names (not ids), its reason and note, and the agreement so far per task.
//
//   pnpm loc:disagreements [--task site|stretch] [--limit 50] [--json]
//   … --test-db --candidates loc_pilot.loc_candidate                       # dry run

import { parseArgs } from 'node:util';
import { decide } from '../src/lib/loc/decide.ts';
import type { CandidateRow, Task } from '../src/lib/loc/item.ts';
import { byItem, currentAnswers, getCandidate, type CurrentAnswer } from '../src/lib/loc/store.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

function said(a: CurrentAnswer, row: CandidateRow): string {
  if (a.featureId && row.payload.task === 'site') {
    const c = row.payload.candidates.find((x) => x.feature_id === a.featureId);
    return `${c?.names[0] ?? a.featureId} [${c?.kind}, ${a.featureId}]`;
  }
  if (a.task === 'stretch' && row.payload.task === 'stretch' && (a.pick === 'end1' || a.pick === 'end2')) {
    const e = a.pick === 'end1' ? row.payload.ends.start : row.payload.ends.end;
    return `chainage 0 at the ${a.pick === 'end1' ? 'line start' : 'line end'} (${e.union ?? '?'}; ${e.joins ?? 'no road'})`;
  }
  return a.pick === 'coarser' ? `coarser: ${a.coarserPlaceId}` : a.pick;
}

run(async (holder) => {
  const { values } = parseArgs({
    options: { ...COMMON_OPTIONS, task: { type: 'string' }, limit: { type: 'string', default: '50' }, json: { type: 'boolean', default: false } },
  });
  const task = values.task as Task | undefined;
  if (task && task !== 'site' && task !== 'stretch') throw new Error('--task is site or stretch');
  const db = (holder.current = await openDb(values['test-db']));
  const table = await candidatesTable(db, values.candidates);
  const items = [...byItem(await currentAnswers(db, table, task))].map(([key, answers]) => ({ key, answers, d: decide(answers) }));

  const stats = new Map<string, Record<string, number>>();
  for (const x of items) {
    const s = stats.get(x.answers[0].task) ?? {};
    s[x.d.status] = (s[x.d.status] ?? 0) + 1;
    stats.set(x.answers[0].task, s);
  }
  for (const [t, s] of stats) {
    const both = (s.accepted ?? 0) + (s.agreed_no_site ?? 0) + (s.disagree ?? 0);
    const agree = both ? (((s.accepted ?? 0) + (s.agreed_no_site ?? 0)) / both) * 100 : 0;
    console.log(`${t}: ${Object.entries(s).map(([k, v]) => `${k} ${v}`).join(', ')}; readers agree on ${agree.toFixed(1)}% of ${both}`);
  }

  const out = [];
  for (const x of items.filter((i) => i.d.status === 'disagree').slice(0, Number(values.limit))) {
    const [recordId, hash] = x.key.split(' ');
    const row = (await getCandidate(db, table, recordId, hash))!;
    const work = row.payload.work;
    out.push({
      record_id: recordId,
      part: row.part ? `${row.part} of ${row.nParts}` : undefined,
      title: work.title_en,
      phrase: row.payload.task === 'site' ? row.payload.phrase.text : `${row.payload.road.name ?? ''} (${row.payload.road.code}), ${row.payload.chainage.text}`,
      readers: x.answers.map((a) => ({ label: a.sessionLabel, said: said(a, row), reason: a.reason, note: a.note ?? undefined, model: a.model })),
    });
  }
  if (values.json) {
    console.log(JSON.stringify(out, null, 1));
    return;
  }
  for (const o of out) {
    console.log(`\n${o.record_id}${o.part ? ` (part ${o.part})` : ''}: ${o.title}\n  asked about: ${o.phrase}`);
    for (const r of o.readers) console.log(`  ${r.label}: ${r.said} — ${r.reason}${r.note ? ` — "${r.note}"` : ''}`);
  }
  if (!out.length) console.log('no disagreements');
});
