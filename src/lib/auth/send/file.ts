// The `file` sender, for a developer's machine and the tests: one JSON file per message in
// DESHMAP_OUTBOX_DIR, readable by its owner only (it holds the address in clear). Names start with
// the time, so they sort in the order sent (src/lib/auth/testing/e2e.ts readOutbox reads them).
// Set up only when the folder is set and absolute, so a relative path cannot land in the repo.

import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Env, Sender } from './index';

function folder(env: Env): string | null {
  const dir = env.DESHMAP_OUTBOX_DIR?.trim();
  return dir && isAbsolute(dir) ? dir : null;
}

export const fileSender: Sender = {
  transport: 'file',
  ways: ['email', 'mobile'],
  setUp: (env) => folder(env) !== null,
  async send(message, { env, now }) {
    const dir = folder(env);
    if (!dir) return { ok: false, why: 'refused' };
    const name = `${String(now.getTime()).padStart(15, '0')}-${randomBytes(4).toString('hex')}.json`;
    const body = { way: message.way, to: message.to, ...(message.subject === undefined ? {} : { subject: message.subject }), text: message.text, at: now.toISOString() };
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await writeFile(join(dir, name), `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      return { ok: true, id: name };
    } catch {
      return { ok: false, why: 'failed' };
    }
  },
};
