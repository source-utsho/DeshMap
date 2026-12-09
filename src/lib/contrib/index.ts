// Citizens' contributions, for the rest of the app (server only). The data layer, the map tiles
// and the work page read approved pins and media through here; the routes of this feature use
// the modules directly.
//
//   const places = await citizenPlacesForWork(workId);   // approved pins: P1, source 'citizen'

import 'server-only';
import { citizenPlacesForRecords, type CitizenPlace } from './store';
import { memberRecordIds } from './places';

export type { CitizenPlace, Contribution, ContributionPhoto } from './store';
export { citizenPlacesForRecords, listForRecords } from './store';
export { memberRecordIds, workSummaries } from './places';
export * from './rules';
export * from './paths';

/** The approved citizen pins of a work (any of its member records). */
export async function citizenPlacesForWork(workId: string): Promise<CitizenPlace[]> {
  return citizenPlacesForRecords(await memberRecordIds(workId));
}
