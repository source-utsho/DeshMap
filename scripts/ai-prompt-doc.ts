// Writes the prompt of src/lib/ai/prompt.ts into docs/AI.md between its PROMPT markers, so the
// instructions agent sessions follow are the ones the API worker sends. Run after changing the
// prompt; src/lib/ai/prompt.test.ts fails until the two agree.
//
//   pnpm exec tsx scripts/ai-prompt-doc.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { SYSTEM_PROMPT } from '../src/lib/ai/prompt.ts';

const path = new URL('../docs/AI.md', import.meta.url);
const doc = readFileSync(path, 'utf8');
const start = '<!-- PROMPT START -->';
const end = '<!-- PROMPT END -->';
const a = doc.indexOf(start);
const b = doc.indexOf(end);
if (a < 0 || b < a) throw new Error('docs/AI.md has no PROMPT START / PROMPT END markers');
const block = `${start}\n\`\`\`text\n${SYSTEM_PROMPT}\n\`\`\`\n${end}`;
writeFileSync(path, doc.slice(0, a) + block + doc.slice(b + end.length));
console.log('docs/AI.md: prompt updated');
