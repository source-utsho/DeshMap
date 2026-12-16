// Measures the agent gates (docs/LOCATE.md "Gates"): agent_site from site items, agent_direction from
// stretch items. Agreement = items whose readers agree / items with two readers (bar: disagree on at
// most 15%); audit = right / (right + wrong + unsure) among audited accepted decisions (bar: 95%,
// lower bound 92% for sites; an unsure verdict is not a right one); back-test = accepted decisions
// on items whose answer is known (a typed pin within 150 m; a known zero end) / accepted (the same
// bars, at least 50), each on current hashes. Prints the measurement; with --record it is stored in
// app.loc_gate_eval and the gate opens or closes on it (the database refuses to open a gate on
// anything but a passing measurement of that method).
//
//   pnpm loc:gate --task site|stretch --backtest <schema.table> [--record]
//   … --test-db --candidates loc_pilot.loc_candidate --backtest loc_pilot.loc_backtest   # dry run

import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { AGENT_GATE_DEFAULTS, decide, judgeAgentGate, scoreBacktest, type AgentThreshold, type BacktestStats } from '../src/lib/loc/decide.ts';
import type { Task } from '../src/lib/loc/item.ts';
import { backtestTruth, byItem, currentAnswers, currentAudits, gateThreshold, methodOf } from '../src/lib/loc/store.ts';
import type { Sql } from '../src/lib/db/index.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

run(async (holder) => {
  const { values } = parseArgs({ options: { ...COMMON_OPTIONS, task: { type: 'string' }, backtest: { type: 'string' }, record: { type: 'boolean', default: false } } });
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
  const threshold = (await gateThreshold(db, method)) as unknown as AgentThreshold;
  const stats = {
    nItems: both.length,
    nAgree: both.filter((i) => i.d.status !== 'disagree').length,
    nRight: verdicts.filter((v) => v === 'right').length,
    nWrong: verdicts.filter((v) => v === 'wrong').length,
    nUnsure: verdicts.filter((v) => v === 'unsure').length,
    backtest: values.backtest ? await measureBacktest(db, await candidatesTable(db, values.backtest), task, threshold.backtest_m ?? AGENT_GATE_DEFAULTS.backtest_m) : null,
  };
  const r = judgeAgentGate(stats, threshold);
  const pct = (x: number | null) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);
  console.log(`${method}: ${stats.nItems} items with two readers, agreement ${pct(r.agreement)}; ` +
    `audits ${stats.nRight}/${r.nAudited} right (${stats.nWrong} wrong, ${stats.nUnsure} unsure), precision ${pct(r.precision)}, lower bound ${pct(r.wilsonLo)}`);
  const b = stats.backtest;
  console.log(b ? `back-test ${values.backtest}: ${b.nItems} items with two readers, ${b.nAccepted} accepted, ${b.nHit} right, precision ${pct(r.backtestPrecision)}, lower bound ${pct(r.backtestWilsonLo)}`
    : 'back-test: none measured (--backtest <table>)');
  console.log(r.passed ? 'passes its bar' : `does not pass:\n  ${r.why.join('\n  ')}`);
  if (!values.record) return;

  let ref = 'unknown';
  try {
    ref = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch { /* not in a checkout */ }
  await db.begin(async (tx) => {
    const [e] = await tx<{ eval_id: string }[]>`
      insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, disagreement, passed, build_ref, detail, note)
      values (${method}, ${b ? 'agent_audit_agreement_backtest' : 'agent_audit_and_agreement'}, ${r.nAudited}, ${stats.nRight},
              ${r.precision === null ? null : r.precision.toFixed(5)}, ${r.wilsonLo === null ? null : r.wilsonLo.toFixed(5)},
              ${r.disagreement === null ? null : r.disagreement.toFixed(5)}, ${r.passed}, ${ref},
              ${tx.json({ ...stats, nAudited: r.nAudited, backtestTable: values.backtest ?? null, backtestPrecision: r.backtestPrecision, backtestWilsonLo: r.backtestWilsonLo, candidates: table, why: r.why } as never)}, ${r.passed ? 'agent readers: bar met' : r.why.join('; ').slice(0, 500)})
      returning eval_id`;
    await tx`update app.loc_gate set enabled = ${r.passed}, last_eval_id = ${e.eval_id}, changed_by = 'scripts/loc-gate.ts' where method = ${method}`;
  });
  console.log(`recorded in app.loc_gate_eval; gate ${method} ${r.passed ? 'opened' : 'closed'}`);
});

/** Decisions on a back-test table's items, scored against their known answers. */
async function measureBacktest(db: Sql, table: string, task: 'site' | 'stretch', maxM: number): Promise<BacktestStats> {
  const truth = await backtestTruth(db, table, task);
  const out: BacktestStats = { nItems: 0, nAccepted: 0, nHit: 0 };
  for (const [key, answers] of byItem(await currentAnswers(db, table, task))) {
    const t = truth.get(key);
    const d = decide(answers);
    if (!t || d.status === 'waiting') continue;
    out.nItems++;
    const s = scoreBacktest(d, t, maxM);
    if (s) out.nAccepted++;
    if (s === 'hit') out.nHit++;
  }
  return out;
}
