// Prints stored AI texts for review: the newest N, or the ones of the given record ids, with whether
// each still matches its work's facts (a text for facts that changed is no longer shown).
//
//   pnpm exec tsx --import ./worker/ai/node-hooks.mjs scripts/ai-show.ts [--limit 20] [--lang bn|en|both] [T-… …]

import { parseArgs } from 'node:util';
import { sql } from '../src/lib/db/index.ts';
import { sheetFor } from '../src/lib/ai/queue.ts';

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string', default: '20' }, lang: { type: 'string', default: 'both' } } });
  const rows = await sql<{ record_id: string; source_hash: string; title_bn: string; title_en: string; summary_bn: string; summary_en: string; model: string; origin: string; created_at: Date }[]>`
    select record_id, source_hash, title_bn, title_en, summary_bn, summary_en, model, origin, created_at from app.ai_text
     ${positionals.length ? sql`where record_id = any(${positionals})` : sql``}
     order by created_at desc, record_id
     limit ${Number(values.limit)}`;
  for (const r of rows) {
    const now = await sheetFor(r.record_id);
    const state = !now ? 'record not in pub' : now.sourceHash === r.source_hash ? 'shown' : 'facts changed, not shown';
    console.log(`\n${r.record_id} · ${r.origin} · ${r.model} · ${r.created_at.toISOString().slice(0, 10)} · ${state}`);
    if (values.lang !== 'en') console.log(`  ${r.title_bn}\n  ${r.summary_bn.split('\n').join('\n  ')}`);
    if (values.lang !== 'bn') console.log(`  ${r.title_en}\n  ${r.summary_en.split('\n').join('\n  ')}`);
  }
  console.log(`\n${rows.length} text(s)`);
}

main()
  .then(() => sql.end())
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
