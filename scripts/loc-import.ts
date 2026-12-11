// Agent-session path, step 2 (docs/LOCATE.md, method 7): checks the answer files reader sessions
// wrote to loc/answers/ and loads the good lines into app.loc_answer; then draws the audit.
//
//   pnpm loc:import [--file loc-queue-site-….jsonl] [--model claude-opus-5-5] [--dry-run] [--no-audit]
//   pnpm loc:import --file loc-audit-site-….jsonl        # a third session's verdicts → app.loc_audit
//   … --test-db --candidates loc_pilot.loc_candidate --dir loc-pilot                     # dry run
//
// Every line is checked against its item as it is *now* (pub.loc_candidate by record and hash): a
// stale hash is refused (drop the line; the item is asked again). The session label is the file's
// name, so the -a and -b halves of one export are two readers. Rejected lines go, with their reasons,
// to answers/<file>.rejected.jsonl. After a load, 5% of the newly accepted decisions (at least 10)
// go into loc/audit/loc-audit-<task>-….jsonl for a third session (docs/LOCATE.md "Audit").

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Sql } from '../src/lib/db/index.ts';
import { auditDrawSize, decide } from '../src/lib/loc/decide.ts';
import { AuditLineSchema, SYNTHETIC_MODEL, answersDir, auditDir, auditFileName, parseFileName, parseJsonl } from '../src/lib/loc/files.ts';
import { candidateIds, renderItem, startIsEnd1, type CandidateRow, type Task } from '../src/lib/loc/item.ts';
import { byItem, currentAnswers, currentAudits, getCandidate, saveAnswer, saveAudit } from '../src/lib/loc/store.ts';
import { describeProblems, validateAnswer, type Problem } from '../src/lib/loc/validate.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

interface Rejected {
  line: number;
  record_id?: string;
  problems: Problem[];
}

const shape = (message: string, field = '(line)'): Problem[] => [{ rule: 'shape', field, message }];

async function importAnswers(db: Sql, table: string, path: string, label: string, opts: { model?: string; dryRun: boolean; testDb: boolean }) {
  const rejected: Rejected[] = [];
  const touched = new Set<string>();
  let saved = 0;
  let exists = 0;
  for (const { line, value, error } of parseJsonl(await readFile(path, 'utf8'))) {
    const v = value as { record_id?: string; input_hash?: string; model?: string } | undefined;
    if (error) {
      rejected.push({ line, problems: shape(error) });
      continue;
    }
    const model = v?.model ?? opts.model;
    if (!model) {
      rejected.push({ line, record_id: v?.record_id, problems: shape('no model: put "model" in the line or pass --model', 'model') });
      continue;
    }
    if (SYNTHETIC_MODEL.test(model) && !opts.testDb) {
      rejected.push({ line, record_id: v?.record_id, problems: shape('a synthetic (dry-run) answer is never loaded into the live database', 'model') });
      continue;
    }
    const item = v?.record_id && v.input_hash && /^[0-9a-f]{32}$/.test(v.input_hash) ? await getCandidate(db, table, v.record_id, v.input_hash) : null;
    const check = validateAnswer(value, item, label);
    if (!check.ok) {
      rejected.push({ line, record_id: v?.record_id, problems: check.problems });
      continue;
    }
    touched.add(`${check.answer.recordId} ${check.answer.inputHash} ${check.answer.task}`);
    if (opts.dryRun) {
      saved++;
      continue;
    }
    if ((await saveAnswer(db, check.answer, label, model)) === 'saved') saved++;
    else exists++;
  }
  return { rejected, saved, exists, touched };
}

async function importAudit(db: Sql, table: string, path: string, label: string, opts: { model?: string; dryRun: boolean; testDb: boolean }) {
  const rejected: Rejected[] = [];
  let saved = 0;
  let exists = 0;
  const decisions = byItem(await currentAnswers(db, table));
  for (const { line, value, error } of parseJsonl(await readFile(path, 'utf8'))) {
    if (error) {
      rejected.push({ line, problems: shape(error) });
      continue;
    }
    const p = AuditLineSchema.safeParse(value);
    if (!p.success) {
      rejected.push({ line, record_id: (value as { record_id?: string })?.record_id, problems: p.error.issues.map((i) => ({ rule: 'shape' as const, field: i.path.join('.') || '(line)', message: i.message })) });
      continue;
    }
    const a = p.data;
    const model = a.model ?? opts.model;
    if (!model || (SYNTHETIC_MODEL.test(model) && !opts.testDb)) {
      rejected.push({ line, record_id: a.record_id, problems: shape(model ? 'a synthetic (dry-run) verdict is never loaded into the live database' : 'no model', 'model') });
      continue;
    }
    const answers = decisions.get(`${a.record_id} ${a.input_hash} ${a.task}`) ?? [];
    if (decide(answers).status !== 'accepted') {
      rejected.push({ line, record_id: a.record_id, problems: [{ rule: 'stale', field: 'input_hash', message: 'stale: this item is not an accepted decision on its current hash; drop the line' }] });
      continue;
    }
    if (answers.some((x) => x.sessionLabel === label)) {
      rejected.push({ line, record_id: a.record_id, problems: shape('the auditor must not be one of the readers', 'auditor') });
      continue;
    }
    if (opts.dryRun) {
      saved++;
      continue;
    }
    const r = await saveAudit(db, { recordId: a.record_id, inputHash: a.input_hash, task: a.task, auditor: label, verdict: a.verdict, note: a.note || null, model });
    if (r === 'saved') saved++;
    else exists++;
  }
  return { rejected, saved, exists, touched: new Set<string>() };
}

/** Audit lines for accepted decisions not audited yet: the item as a reader sees it, plus the decision in this file's ids. */
async function drawAudit(db: Sql, table: string, dir: string, newlyAccepted: Map<Task, number>, pending: Set<string>): Promise<string[]> {
  const written: string[] = [];
  const stamp = new Date();
  for (const [task, n] of newlyAccepted) {
    const want = auditDrawSize(n);
    if (!want) continue;
    const audited = await currentAudits(db, table, task);
    const items = [...byItem(await currentAnswers(db, table, task))]
      .map(([key, answers]) => ({ key, answers, d: decide(answers) }))
      .filter((x) => x.d.status === 'accepted' && !audited.has(x.key) && !pending.has(x.key))
      .sort((x, y) => (md5(`dm-loc-audit:${x.key}`) < md5(`dm-loc-audit:${y.key}`) ? -1 : 1))
      .slice(0, want);
    if (!items.length) continue;
    const name = auditFileName(task, stamp, 1);
    const salt = name.replace(/\.jsonl$/, '');
    const lines: string[] = [];
    for (const x of items) {
      const [recordId, hash] = x.key.split(' ');
      const row = (await getCandidate(db, table, recordId, hash)) as CandidateRow;
      const line = renderItem(row, salt);
      let pick: string;
      if (x.d.status === 'accepted' && x.d.featureId && row.payload.task === 'site') {
        pick = candidateIds(salt, row.payload.candidates.map((c) => c.feature_id)).get(x.d.featureId)!;
      } else {
        const atStart = x.d.status === 'accepted' && x.d.end === 'end1';
        pick = atStart === startIsEnd1(salt, recordId) ? 'end1' : 'end2';
      }
      lines.push(JSON.stringify({ ...line, decision: { pick } }));
    }
    await writeFile(join(dir, name), `${lines.join('\n')}\n`, 'utf8');
    written.push(`${name} (${lines.length})`);
  }
  return written;
}

const md5 = (s: string) => createHash('md5').update(s).digest('hex');

async function pendingAudits(dir: string): Promise<Set<string>> {
  const out = new Set<string>();
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    if (!f.endsWith('.jsonl')) continue;
    for (const { value } of parseJsonl(await readFile(join(dir, f), 'utf8'))) {
      const v = value as { record_id?: string; input_hash?: string; task?: string };
      if (v?.record_id) out.add(`${v.record_id} ${v.input_hash} ${v.task}`);
    }
  }
  return out;
}

run(async (holder) => {
  const { values } = parseArgs({
    options: {
      ...COMMON_OPTIONS,
      file: { type: 'string' },
      model: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'no-audit': { type: 'boolean', default: false },
    },
  });
  const db = (holder.current = await openDb(values['test-db']));
  const table = await candidatesTable(db, values.candidates);
  const dir = answersDir(values.dir);
  await mkdir(dir, { recursive: true });
  const files = values.file
    ? [values.file]
    : (await readdir(dir)).filter((f) => f.endsWith('.jsonl') && !f.endsWith('.rejected.jsonl')).sort();
  if (!files.length) {
    console.log(`no answer files in ${dir}`);
    return;
  }

  // what was accepted before, to count what this import newly accepts
  const before = new Set([...byItem(await currentAnswers(db, table))].filter(([, a]) => decide(a).status === 'accepted').map(([k]) => k));
  const totals = { saved: 0, exists: 0, rejected: 0 };
  const reasons = new Map<string, number>();
  const opts = { model: values.model, dryRun: values['dry-run'], testDb: values['test-db'] };
  for (const file of files) {
    const name = parseFileName(file);
    if (!name) {
      console.log(`${file}: not a loc-queue-… or loc-audit-… file name; skipped`);
      continue;
    }
    const r = name.file === 'audit'
      ? await importAudit(db, table, join(dir, file), name.label, opts)
      : await importAnswers(db, table, join(dir, file), name.label, opts);
    const rejectPath = join(dir, file.replace(/\.jsonl$/, '.rejected.jsonl'));
    if (r.rejected.length) await writeFile(rejectPath, `${r.rejected.map((x) => JSON.stringify(x)).join('\n')}\n`, 'utf8');
    else await rm(rejectPath, { force: true });
    totals.saved += r.saved;
    totals.exists += r.exists;
    totals.rejected += r.rejected.length;
    for (const x of r.rejected) for (const p of x.problems) reasons.set(p.rule, (reasons.get(p.rule) ?? 0) + 1);
    console.log(`${file}: ${opts.dryRun ? 'would load' : 'loaded'} ${r.saved}, already there ${r.exists}, rejected ${r.rejected.length}`);
    for (const x of r.rejected) console.log(`  line ${x.line}${x.record_id ? ` ${x.record_id}` : ''}:\n    ${describeProblems(x.problems).split('\n').join('\n    ')}`);
  }
  console.log(`\nin all: ${opts.dryRun ? 'would load' : 'loaded'} ${totals.saved}, already there ${totals.exists}, rejected ${totals.rejected}` +
    (reasons.size ? ` (${[...reasons].map(([k, v]) => `${k} ${v}`).join(', ')})` : ''));

  if (!opts.dryRun && !values['no-audit']) {
    const after = [...byItem(await currentAnswers(db, table))].filter(([, a]) => decide(a).status === 'accepted');
    const fresh = new Map<Task, number>();
    for (const [k, a] of after) if (!before.has(k)) fresh.set(a[0].task, (fresh.get(a[0].task) ?? 0) + 1);
    const adir = auditDir(values.dir);
    await mkdir(adir, { recursive: true });
    const pending = new Set([...(await pendingAudits(adir))]);
    const written = await drawAudit(db, table, adir, fresh, pending);
    console.log(`newly accepted: ${[...fresh].map(([t, n]) => `${t} ${n}`).join(', ') || 'none'}` +
      (written.length ? `; audit drawn into ${adir}:\n  ${written.join('\n  ')}` : '; no audit file'));
  }
  if (totals.rejected) process.exitCode = 2;
});
