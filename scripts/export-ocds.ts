// Writes the nightly OCDS bulk file: every work with an e-GP record as one OCDS 1.1 release per
// line, gzipped, into $DESHMAP_EXPORT_DIR/public (served at /data/download), with manifest.json
// beside it. Run it after the nightly swap of `pub`:
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a
//   pnpm export:ocds                      # the whole file (about 1.25 million releases)
//   pnpm export:ocds --limit 5000 --out /tmp/x   # a quick trial elsewhere
//
// The file is written beside the old one and renamed over it only when complete and checked: a
// failed or interrupted run leaves the previous file and manifest as they were. Releases are
// checked against the OCDS schema as they go (the first 1,000, then one in 500); any failure stops
// the run. If `pub` is rebuilt while the file is being written, the run starts again from the
// beginning (at most twice), so a file never mixes two builds. No long transaction is held: the
// nightly swap is never kept waiting.

import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { createGzip } from 'node:zlib';

import { feedClock } from '../src/lib/data/sections.ts';
import { sql } from '../src/lib/db/index.ts';
import { BULK_FILE, MANIFEST_FILE, publicDir, readManifest, type BulkFile, type BulkManifest } from '../src/lib/ocds/bulk.ts';
import { LOCATION_EXTENSION_URL } from '../src/lib/ocds/extension.ts';
import { buildRelease, DATA_LICENSE } from '../src/lib/ocds/release.ts';
import { listOcdsWorkIds, pubBuiltAt, readOcdsWorks } from '../src/lib/ocds/source.ts';
import type { OcdsWork } from '../src/lib/ocds/types.ts';
import { formatErrors, validateRelease } from '../src/lib/ocds/validate.ts';

const { values: args } = parseArgs({
  options: {
    out: { type: 'string' },
    limit: { type: 'string' },
    batch: { type: 'string', default: '500' },
    parallel: { type: 'string', default: '6' },
    quiet: { type: 'boolean', default: false },
  },
});

const BATCH = Math.max(50, Math.min(5000, Number(args.batch) || 500));
// The time goes to reading `pub.record` in work order (random reads on a 3 GB table), so several
// batches are read at once; they are still written in order.
const PARALLEL = Math.max(1, Math.min(8, Number(args.parallel) || 6));
const LIMIT = args.limit ? Math.max(1, Number(args.limit)) : Infinity;
const VALIDATE_FIRST = 1000;
const VALIDATE_EVERY = 500;
/** How often (in groups of batches) the run checks that `pub` has not been rebuilt under it. */
const BUILD_CHECK_EVERY = 10;

class RebuiltError extends Error {}

function log(message: string): void {
  if (!args.quiet) console.log(`[export-ocds ${new Date().toISOString().slice(11, 19)}] ${message}`);
}

interface Written {
  releases: number;
  bytes: number;
  sha256: string;
  validated: number;
  invalid: number;
}

/** Streams every release into `tmpPath`; resolves with what was written. */
async function writeFile_(tmpPath: string, builtAt: string): Promise<Written> {
  const today = feedClock().today;
  const hash = createHash('sha256');
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      hash.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  const gzip = createGzip({ level: 6 });
  const done = pipeline(gzip, counter, createWriteStream(tmpPath));

  let releases = 0;
  let validated = 0;
  let invalid = 0;
  let after: string | null = null;
  let batches = 0;
  const started = Date.now();

  const write = (text: string) => (gzip.write(text) ? Promise.resolve() : new Promise<void>((resolve) => gzip.once('drain', resolve)));

  /** The next PARALLEL batches after `from`, read at once. */
  const readGroup = async (from: string | null): Promise<{ works: OcdsWork[]; last: string | null }> => {
    const ids = await listOcdsWorkIds(from, BATCH * PARALLEL);
    if (ids.length === 0) return { works: [], last: null };
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += BATCH) chunks.push(ids.slice(i, i + BATCH));
    const works = await Promise.all(chunks.map((c) => readOcdsWorks(c)));
    return { works: works.flat(), last: ids[ids.length - 1] };
  };

  // The next group is read while this one is turned into text.
  let next = readGroup(after);
  try {
    for (;;) {
      const group = await next;
      if (group.works.length === 0 || releases >= LIMIT) break;
      after = group.last;
      next = readGroup(after);
      const lines: string[] = [];
      for (const work of group.works) {
        if (releases >= LIMIT) break;
        const release = buildRelease(work, { today, fallbackDate: builtAt });
        if (!release) continue;
        if (releases < VALIDATE_FIRST || releases % VALIDATE_EVERY === 0) {
          validated += 1;
          const errors = validateRelease(release);
          if (errors.length) {
            invalid += 1;
            console.error(`[export-ocds] invalid release for work ${work.workId}:\n${formatErrors(errors)}`);
          }
        }
        lines.push(JSON.stringify(release));
        releases += 1;
      }
      if (lines.length) await write(`${lines.join('\n')}\n`);
      batches += 1;
      if (batches % BUILD_CHECK_EVERY === 0) {
        if ((await pubBuiltAt()) !== builtAt) throw new RebuiltError('pub was rebuilt while the file was being written');
        const rate = Math.round(releases / ((Date.now() - started) / 1000));
        log(`${releases.toLocaleString('en')} releases (${rate.toLocaleString('en')}/s), ${(bytes / 1e6).toFixed(1)} MB so far`);
      }
    }
    // Let the pending read settle before the stream closes, so nothing is left running.
    await next.catch(() => undefined);
    gzip.end();
    await done;
  } catch (error) {
    gzip.destroy();
    await done.catch(() => undefined);
    throw error;
  }
  if ((await pubBuiltAt()) !== builtAt) throw new RebuiltError('pub was rebuilt while the file was being written');
  return { releases, bytes, sha256: hash.digest('hex'), validated, invalid };
}

async function main(): Promise<void> {
  const dir = args.out ?? publicDir();
  if (!dir) throw new Error('DESHMAP_EXPORT_DIR is not set (load the settings) and no --out was given');
  await mkdir(dir, { recursive: true });
  const tmpPath = join(dir, `.${BULK_FILE}.${process.pid}.tmp`);

  for (let attempt = 1; ; attempt++) {
    const builtAt = await pubBuiltAt();
    if (!builtAt) throw new Error('pub.build_info is empty: is pub built?');
    const started = Date.now();
    log(`writing ${BULK_FILE} from the pub built at ${builtAt}${Number.isFinite(LIMIT) ? ` (at most ${LIMIT} releases)` : ''}`);
    let written: Written;
    try {
      written = await writeFile_(tmpPath, builtAt);
    } catch (error) {
      await rm(tmpPath, { force: true });
      if (error instanceof RebuiltError && attempt < 3) {
        log(`${error.message}; starting again`);
        continue;
      }
      throw error;
    }
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    if (written.invalid > 0) {
      await rm(tmpPath, { force: true });
      throw new Error(`${written.invalid} of ${written.validated} checked releases are not valid OCDS; the previous file is kept`);
    }
    if (written.releases === 0) {
      await rm(tmpPath, { force: true });
      throw new Error('no releases were written; the previous file is kept');
    }
    const size = (await stat(tmpPath)).size;
    if (size !== written.bytes) throw new Error(`size mismatch: wrote ${written.bytes} bytes, file has ${size}`);

    const entry: BulkFile = {
      name: BULK_FILE,
      kind: 'ocds-releases',
      format: 'application/x-ndjson+gzip',
      bytes: written.bytes,
      sha256: written.sha256,
      releases: written.releases,
      dataBuiltAt: builtAt,
      createdAt: new Date().toISOString(),
      seconds,
      ocdsVersion: '1.1',
      extensions: [LOCATION_EXTENSION_URL],
      license: DATA_LICENSE,
      validated: written.validated,
      invalid: written.invalid,
    };
    const previous = await readManifest(dir);
    const manifest: BulkManifest = { files: [...(previous?.files ?? []).filter((f) => f.name !== BULK_FILE), entry] };
    // The file first, then the manifest that describes it: a reader that sees the new manifest finds the new file.
    await rename(tmpPath, join(dir, BULK_FILE));
    const manifestTmp = join(dir, `.${MANIFEST_FILE}.${process.pid}.tmp`);
    await writeFile(manifestTmp, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(manifestTmp, join(dir, MANIFEST_FILE));
    log(
      `done: ${written.releases.toLocaleString('en')} releases, ${(written.bytes / 1e6).toFixed(1)} MB, ${seconds} s; ` +
        `${written.validated.toLocaleString('en')} checked against the OCDS schema, all valid`,
    );
    return;
  }
}

main()
  .then(() => sql.end({ timeout: 5 }))
  .catch(async (error: unknown) => {
    console.error(`[export-ocds] failed: ${error instanceof Error ? error.message : String(error)}`);
    await sql.end({ timeout: 5 });
    process.exit(1);
  });
