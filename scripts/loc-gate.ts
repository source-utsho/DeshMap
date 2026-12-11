// Measures the agent gates (docs/LOCATE.md "Gates"): agent_site from site items, agent_direction from
// stretch items. Agreement = items whose readers agree / items with two readers (bar: disagree on at
// most 15%); audit = right / (right + wrong) among audited accepted decisions (bar: 95%, lower bound
// 92% for sites), each on current hashes. Prints the measurement; with --record it is stored in
// app.loc_gate_eval and the gate opens or closes on it (the database refuses to open a gate on
// anything but a passing measurement of that method).
//
//   pnpm loc:gate --task site|stretch [--record]
//   … --test-db --candidates loc_pilot.loc_candidate                       # dry run

import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { decide, judgeAgentGate, type AgentThreshold } from '../src/lib/loc/decide.ts';
import type { Task } from '../src/lib/loc/item.ts';
import { byItem, currentAnswers, currentAudits, gateThreshold, methodOf } from '../src/lib/loc/store.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

run(async (holder) => {
  const { values } = parseArgs({ options: { ...COMMON_OPTIONS, task: { type: 'string' }, record: { type: 'boolean', default: false } } });
  const task = values.task as Task;
  if (task !== 'site' && task !== 'stretch') throw new Error('--task is site or stretch');
  const method = methodOf(task);
  const db = (holder.current = await openDb(values['test-db']));
  const table = await candidatesTable(db, values.candidates);

  const items = [...byItem(await currentAnswers(db, table, task))].map(([key, a]) => ({ key, d: decide(a) }));
  const both = items.filter((i) => i.d.status !== 'waiting');
  const audits = await currentAudits(db, table, task);
  const accepted = new Set(items.filter((i) => i.d.status === 'accepted').map((i) => i.key));
  const verdicts = [...audits].filter(([k]) => accepted.has(k)).map(([, v]) => v);
  const stats = {
    nItems: both.length,
    nAgree: both.filter((i) => i.d.status !== 'disagree').length,
    nAudited: verdicts.filter((v) => v !== 'unsure').length,
    nRight: verdicts.filter((v) => v === 'right').length,
    nUnsure: verdicts.filter((v) => v === 'unsure').length,
  };
  const threshold = (await gateThreshold(db, method)) as unknown as AgentThreshold;
  const r = judgeAgentGate(stats, threshold);
  const pct = (x: number | null) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);
  console.log(`${method}: ${stats.nItems} items with two readers, agreement ${pct(r.agreement)}; ` +
    `audits ${stats.nRight}/${stats.nAudited} right (${stats.nUnsure} unsure), precision ${pct(r.precision)}, lower bound ${pct(r.wilsonLo)}`);
  console.log(r.passed ? 'passes its bar' : `does not pass:\n  ${r.why.join('\n  ')}`);
  if (!values.record) return;

  let ref = 'unknown';
  try {
    ref = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch { /* not in a checkout */ }
  await db.begin(async (tx) => {
    const [e] = await tx<{ eval_id: string }[]>`
      insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, disagreement, passed, build_ref, detail, note)
      values (${method}, 'agent_audit_and_agreement', ${stats.nAudited}, ${stats.nRight},
              ${r.precision === null ? null : r.precision.toFixed(5)}, ${r.wilsonLo === null ? null : r.wilsonLo.toFixed(5)},
              ${r.disagreement === null ? null : r.disagreement.toFixed(5)}, ${r.passed}, ${ref},
              ${tx.json({ ...stats, candidates: table, why: r.why })}, ${r.passed ? 'agent readers: bar met' : r.why.join('; ').slice(0, 500)})
      returning eval_id`;
    await tx`update app.loc_gate set enabled = ${r.passed}, last_eval_id = ${e.eval_id}, changed_by = 'scripts/loc-gate.ts' where method = ${method}`;
  });
  console.log(`recorded in app.loc_gate_eval; gate ${method} ${r.passed ? 'opened' : 'closed'}`);
});
