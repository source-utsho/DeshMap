import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOC_PROMPT, LOC_PROMPT_VERSION } from './prompt';
import { AnswerLineSchema, REASONS, REASONS_FOR } from './validate';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('the instruction sheet', () => {
  it('is the text docs/LOCATE.md quotes between its markers, under the same version', () => {
    const doc = read('../../../docs/LOCATE.md');
    const quoted = /<!-- LOC PROMPT START -->\n([\s\S]*?)\n<!-- LOC PROMPT END -->/.exec(doc)?.[1];
    expect(quoted).toBe(LOC_PROMPT);
    expect(doc).toContain(`(prompt version \`${LOC_PROMPT_VERSION}\`)`);
  });

  it('has the version the build hashes with (etl.loc_prompt_version)', () => {
    expect(read('../../../etl/build/loc_agent_rules.sql')).toContain(`returns text language sql immutable as $$ select '${LOC_PROMPT_VERSION}' $$`);
  });

  it('names every reason the checks accept, and the database accepts them all', () => {
    for (const r of REASONS) expect(LOC_PROMPT).toContain(`\`${r}\``);
    const migration = read('../../../db/migrations/349_loc_answer_several_sites.sql');
    const inDb = [...migration.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).filter((r) => r !== 'loc_answer_reason_check');
    expect([...inDb].sort()).toEqual([...REASONS].sort());
    expect(REASONS_FOR.multi_site).toEqual(['several_sites']);
  });

  it('shows an answer line in the shape the importer reads', () => {
    const example = /\n(\{"record_id".+\})\n/.exec(LOC_PROMPT)?.[1];
    const line = JSON.parse(example!.replace('<copied>', 'T-1').replace('<copied>', 'a'.repeat(32)).replace('<your model id>', 'm'));
    expect(AnswerLineSchema.safeParse(line).success).toBe(true);
  });
});

describe('the audit sheet', () => {
  it('is the text docs/LOCATE.md quotes between its markers', async () => {
    const { LOC_AUDIT_PROMPT } = await import('./prompt');
    const doc = read('../../../docs/LOCATE.md');
    expect(/<!-- LOC AUDIT START -->\n([\s\S]*?)\n<!-- LOC AUDIT END -->/.exec(doc)?.[1]).toBe(LOC_AUDIT_PROMPT);
    expect(LOC_AUDIT_PROMPT).toContain(LOC_PROMPT_VERSION);
    const example = /\n(\{"record_id".+\})$/.exec(LOC_AUDIT_PROMPT)?.[1];
    const { AuditLineSchema } = await import('./files');
    expect(AuditLineSchema.safeParse(JSON.parse(example!.replace('<copied>', 'T-1').replace('<copied>', 'a'.repeat(32)))).success).toBe(true);
  });
});
