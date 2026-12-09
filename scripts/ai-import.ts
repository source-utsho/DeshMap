// Session path, step 2 (docs/AI.md): checks the answer files agent sessions wrote to
// $DESHMAP_EXPORT_DIR/ai/answers/ and loads the good ones into app.ai_text with origin 'session'.
// Every answer is checked against the work's fact sheet as it is *now*: an answer written for facts
// that have since changed is refused as stale. Rejected lines go, with their reasons, to
// answers/<file>.rejected.jsonl, so the session can fix them and import again.
//
//   pnpm ai:import [--file ai-queue-….jsonl] [--model claude-opus-5-5] [--dry-run] [--replace]

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { sql } from '../src/lib/db/index.ts';
import { AnswerLineSchema, answersDir, parseJsonl } from '../src/lib/ai/files.ts';
import { loadGazetteer } from '../src/lib/ai/gazetteer.ts';
import { PROMPT_VERSION } from '../src/lib/ai/prompt.ts';
import { sheetFor } from '../src/lib/ai/queue.ts';
import { removeRequests, saveAiText } from '../src/lib/ai/store.ts';
import { describeProblems, validateAnswer, type Problem } from '../src/lib/ai/validate.ts';

interface Rejected {
  line: number;
  record_id?: string;
  problems: Problem[];
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      model: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      replace: { type: 'boolean', default: false },
    },
  });
  const dir = answersDir();
  await mkdir(dir, { recursive: true });
  const files = values.file
    ? [values.file]
    : (await readdir(dir)).filter((f) => f.endsWith('.jsonl') && !f.endsWith('.rejected.jsonl')).sort();
  if (files.length === 0) {
    console.log(`no answer files in ${dir}`);
    return;
  }
  const gazetteer = await loadGazetteer();
  const totals = { accepted: 0, exists: 0, rejected: 0 };
  const reasons = new Map<string, number>();

  for (const file of files) {
    const path = join(dir, file);
    const rejected: Rejected[] = [];
    let accepted = 0;
    let exists = 0;
    for (const { line, value, error } of parseJsonl(await readFile(path, 'utf8'))) {
      const reject = (problems: Problem[], recordId?: string) => {
        rejected.push({ line, record_id: recordId, problems });
        for (const p of problems) reasons.set(p.rule, (reasons.get(p.rule) ?? 0) + 1);
      };
      if (error) {
        reject([{ rule: 'shape', field: '(line)', message: error }]);
        continue;
      }
      const parsed = AnswerLineSchema.safeParse(value);
      if (!parsed.success) {
        const id = (value as { record_id?: string } | null)?.record_id;
        reject(
          parsed.error.issues.map((i) => ({ rule: 'shape' as const, field: i.path.join('.') || '(line)', message: i.message })),
          id,
        );
        continue;
      }
      const a = parsed.data;
      const model = a.model ?? values.model;
      if (!model) {
        reject([{ rule: 'shape', field: 'model', message: 'no model: put "model" in the line or pass --model' }], a.record_id);
        continue;
      }
      const current = await sheetFor(a.record_id);
      if (!current) {
        reject([{ rule: 'shape', field: 'record_id', message: 'this record is not in pub (any more)' }], a.record_id);
        continue;
      }
      if (current.sourceHash !== a.source_hash) {
        reject(
          [{ rule: 'shape', field: 'source_hash', message: `stale: the facts changed since the queue file was written (now ${current.sourceHash}); export again` }],
          a.record_id,
        );
        continue;
      }
      const check = validateAnswer(
        { title_bn: a.title_bn, title_en: a.title_en, summary_bn: a.summary_bn, summary_en: a.summary_en },
        current.sheet,
        { gazetteer },
      );
      if (!check.ok) {
        reject(check.problems, a.record_id);
        continue;
      }
      if (values['dry-run']) {
        accepted++;
        continue;
      }
      const saved = await saveAiText(
        { recordId: current.work.recordId, sourceHash: a.source_hash, answer: check.answer, model, origin: 'session', promptVersion: PROMPT_VERSION },
        { replace: values.replace },
      );
      if (saved === 'exists') exists++;
      else accepted++;
      await removeRequests(current.work.records.map((r) => r.recordId));
    }

    const rejectPath = join(dir, file.replace(/\.jsonl$/, '.rejected.jsonl'));
    if (rejected.length) await writeFile(rejectPath, `${rejected.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
    else await rm(rejectPath, { force: true });

    totals.accepted += accepted;
    totals.exists += exists;
    totals.rejected += rejected.length;
    console.log(`${file}: ${values['dry-run'] ? 'would load' : 'loaded'} ${accepted}, already there ${exists}, rejected ${rejected.length}`);
    for (const r of rejected) {
      console.log(`  line ${r.line}${r.record_id ? ` ${r.record_id}` : ''}:\n    ${describeProblems(r.problems).split('\n').join('\n    ')}`);
    }
  }
  console.log(
    `\nin all: ${values['dry-run'] ? 'would load' : 'loaded'} ${totals.accepted}, already there ${totals.exists}, rejected ${totals.rejected}` +
      (reasons.size ? ` (${[...reasons].map(([k, v]) => `${k} ${v}`).join(', ')})` : ''),
  );
  if (totals.rejected) process.exitCode = 2;
}

main()
  .then(() => sql.end())
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
