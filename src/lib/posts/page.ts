// The page a post is for, and what the post keeps of it from the day it is made
// (docs/specs/network-3-posts/PLAN.md §2 c): the page's own id, its name as its heading gives it, and
// for a work the stage of that day. So the post can still say what it was about when the record is
// gone (C30), and what the stage was when it has changed (C22). Read from `pub` as the page reads it.

import 'server-only';
import { workHeadline } from '@/components/work/WorkCard';
import { officeNameFor } from '../ai/organizations';
import { clipLine } from '../contrib/rules';
import { getFirm, getOffice, getPlace, workIdOfRecord } from '../data';
import { loadCardsAligned } from '../data/card';
import { feedClock } from '../data/sections';
import { normaliseFollowId } from '../follow/types';
import { placeName, type Lang, type StageKey } from '../i18n';
import type { PageKind, PageRef } from './types';

export interface PostPage extends PageRef {
  titleBn: string;
  titleEn: string;
  /** A work's stage today, as its page shows it; null for the other kinds of page. */
  stage: StageKey | null;
  /** A work whose plan is old with no tender seen since. */
  planStale: boolean;
}

/** app.post takes 300 code points. One work in ten has a longer title in the record, but a headline of its own. */
const TITLE_MAX = 300;

function pageOf(kind: PageKind, id: string, heading: (lang: Lang) => string, work?: { stage: StageKey; planStale: boolean }): PostPage {
  const title = (lang: Lang) => clipLine(heading(lang), TITLE_MAX, TITLE_MAX);
  return { kind, id, titleBn: title('bn'), titleEn: title('en'), stage: work?.stage ?? null, planStale: work?.planStale ?? false };
}

/**
 * The page somebody means, or null when there is none. Any record id of a work means the work, under
 * its own id; a place that was replaced means the one that took over, as its address leads there.
 */
export async function resolvePage(ref: PageRef, now: Date = new Date()): Promise<PostPage | null> {
  const id = normaliseFollowId(ref.kind, ref.id);
  if (!id) return null;
  switch (ref.kind) {
    case 'work': {
      const workId = await workIdOfRecord(id);
      if (!workId) return null;
      const [card] = await loadCardsAligned([{ workId }], feedClock(now).today);
      return card && pageOf('work', card.recordId, (lang) => workHeadline(card, lang), { stage: card.stage, planStale: Boolean(card.planStale) });
    }
    case 'place': {
      let place = await getPlace(id);
      // One step is enough: the build refuses a successor that is not current itself.
      if (place && place.status !== 'current' && place.successorId) place = await getPlace(place.successorId);
      return place && pageOf('place', place.placeId, (lang) => placeName(place, lang));
    }
    case 'office': {
      const office = await getOffice(id);
      return office && pageOf('office', office.officeId, (lang) => officeNameFor(office.name, lang));
    }
    case 'firm': {
      const firm = await getFirm(id);
      return firm && pageOf('firm', firm.firmId, () => firm.name);
    }
  }
}
