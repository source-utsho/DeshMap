// The `file` sender, for a developer's machine and the tests: one JSON file per message in
// DESHMAP_OUTBOX_DIR, readable by its owner only (it holds the address in clear). Names start with
// the time, so they sort in the order sent (src/lib/auth/testing/e2e.ts readOutbox reads them).
// Set up only when the folder is set and absolute, so a relative path cannot land in the repo, and
// never in a production build unless DESHMAP_E2E=1 says it is the e2e server (playwright.config.ts
// sets it for E2E_NET2, whose E2E_PROD=1 runs `next start`): it writes addresses and codes in
// clear, so it must not run on the live site by accident. A folder that group or others can read
// is refused, not tightened: a developer's folder is theirs to change.

import { randomBytes } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Env, Sender } from './index';

function folder(env: Env): string | null {
  if (env.NODE_ENV === 'production' && env.DESHMAP_E2E?.trim() !== '1') return null;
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
      const made = await stat(dir);
      if (!made.isDirectory()) return { ok: false, why: 'failed' };
      if ((made.mode & 0o077) !== 0) {
        // The folder's name only: never the address or the code.
        console.warn(`file sender: refused, DESHMAP_OUTBOX_DIR is readable by group or others (mode ${(made.mode & 0o777).toString(8)}); chmod 700 it`);
        return { ok: false, why: 'refused' };
      }
      await writeFile(join(dir, name), `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      return { ok: true, id: name };
    } catch {
      return { ok: false, why: 'failed' };
    }
  },
};
