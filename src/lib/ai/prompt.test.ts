import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FactSheet } from './facts';
import { ANSWER_JSON_SCHEMA, PROMPT_VERSION, SYSTEM_PROMPT, userMessage } from './prompt';
import { CANAL_SHEET } from './test-fixtures';
import { AnswerSchema, validateAnswer } from './validate';

describe('the prompt', () => {
  it('is quoted word for word in docs/AI.md, which agent sessions follow', () => {
    const doc = readFileSync(new URL('../../../docs/AI.md', import.meta.url), 'utf8');
    expect(doc).toContain(SYSTEM_PROMPT);
    expect(doc).toContain(PROMPT_VERSION);
  });

  it('holds an example answer that passes every check against its own example sheet', () => {
    const sheetJson = /Fact sheet \(shortened\):\n(.+)\nAnswer:/.exec(SYSTEM_PROMPT)?.[1];
    const answerJson = /Answer:\n(.+)$/.exec(SYSTEM_PROMPT)?.[1];
    expect(sheetJson && answerJson).toBeTruthy();
    const sheet = JSON.parse(sheetJson!) as FactSheet;
    const result = validateAnswer(JSON.parse(answerJson!), sheet);
    expect(result.ok ? [] : result.problems).toEqual([]);
  });

  it('sends the sheet as canonical JSON, so the same facts are the same message', () => {
    const reverse = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverse) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)])) : v;
    const reordered = reverse(CANAL_SHEET) as FactSheet;
    expect(Object.keys(reordered)[0]).not.toBe(Object.keys(CANAL_SHEET)[0]);
    expect(userMessage(reordered)).toBe(userMessage(CANAL_SHEET));
    expect(userMessage(CANAL_SHEET).startsWith('Fact sheet:\n{"buyer":')).toBe(true);
  });

  it('asks for the shape the checks expect', () => {
    expect(Object.keys(ANSWER_JSON_SCHEMA.properties).sort()).toEqual(Object.keys(AnswerSchema.shape).sort());
    expect(ANSWER_JSON_SCHEMA.additionalProperties).toBe(false);
  });
});
