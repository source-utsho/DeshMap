// Made-up "about here" markers for the e2e tests: `pub.work_about` has no rows until the gate opens,
// and tests may not write `pub`. The tests write a JSON file (e2e/fixtures.ts writeAboutFixture) and
// name it to their server in E2E_ABOUT_FIXTURE; its rows then stand in place of the table's, gate or
// no gate. Read only while DESHMAP_E2E=1, which is never set on the live site: without it this is dead
// in every build, a production one included (about-fixture.test.ts). The switch still decides.

import 'server-only';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { z } from 'zod';

type Env = Record<string, string | undefined>;

const text = z.string().nullish();
const RowSchema = z.object({
  workId: z.string().regex(/^\d{1,18}$/),
  part: z.number().int().min(0),
  nParts: z.number().int().min(1),
  list: z.string(),
  licence: z.string(),
  lon: z.number(),
  lat: z.number(),
  /** As `work_about.how -> 'feature'`. */
  feature: z.object({ name_en: text, name_bn: text, kind: text, union: text, union_bn: text, upazila: text, upazila_bn: text }),
});
export type AboutFixtureRow = z.infer<typeof RowSchema>;

/** The file's path, or null when this is not the e2e server. */
export function aboutFixturePath(env: Env = process.env): string | null {
  if (env.DESHMAP_E2E?.trim() !== '1') return null;
  const path = env.E2E_ABOUT_FIXTURE?.trim();
  return path && isAbsolute(path) ? path : null;
}

/**
 * The fixture's rows and a mark of its content, or null when there is no fixture. A file not written
 * yet has no rows; a broken one is an error, so a test never passes on it by accident.
 */
export async function aboutFixture(env: Env = process.env): Promise<{ rows: AboutFixtureRow[]; hash: string } | null> {
  const path = aboutFixturePath(env);
  if (!path) return null;
  let body: string;
  try {
    body = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return { rows: [], hash: 'none' };
    throw error;
  }
  return { rows: z.array(RowSchema).parse(JSON.parse(body)), hash: createHash('sha256').update(body).digest('base64url').slice(0, 10) };
}
