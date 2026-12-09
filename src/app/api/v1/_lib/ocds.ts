// Building OCDS packages for the API from the same reader and builder as the nightly bulk file
// (src/lib/ocds), so a release is the same wherever it is fetched.

import 'server-only';
import { feedClock, pubBuiltAt } from '@/lib/data';
import { buildRelease } from '@/lib/ocds/release';
import { readOcdsWorks } from '@/lib/ocds/source';
import type { OcdsRelease } from '@/lib/ocds/types';
import { isoFromPg } from './query';

/** When the data was built, ISO: the packages' publishedDate and the fallback release date. */
export async function dataBuiltAt(): Promise<string> {
  return isoFromPg(await pubBuiltAt()) ?? new Date().toISOString();
}

/** The releases of these works, in the order given; works that have none (council works, ADP projects) are left out. */
export async function releasesOf(workIds: string[]): Promise<OcdsRelease[]> {
  const fallbackDate = await dataBuiltAt();
  const today = feedClock().today;
  const works = await readOcdsWorks(workIds);
  return works.map((w) => buildRelease(w, { today, fallbackDate })).filter((r): r is OcdsRelease => r !== null);
}
