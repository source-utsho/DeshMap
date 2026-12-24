import type { Translation } from '../../core';
import type { feed as source } from '../bn/feed';

export const feed: Translation<typeof source> = {
  'heading': 'Works here',

  'section.tender_open': 'Tender open now',
  'section.under_way': 'Under way',
  'section.overdue': 'Past the finish date',
  'section.planned_this_year': 'Planned this year',
  // Every finished work, newest first: its count is all of them since 2012, not "recently" (review round 2).
  'section.finished_recently': 'Finished, newest first',
  'section.planned': 'Planned',
  'section.tender_closed': 'Tender closed, not yet awarded',
  'section.completion_unpublished': 'Completion not published',
  'section.completed': 'Completed',
  'section.cancelled': 'Cancelled',
  'section.unplaced': 'Place not known',
  'section.coarser': 'Also somewhere in {place}',
  'section.works': 'All works',

  'note.tender_open': 'The tender that closes first comes first.',
  'note.planned_this_year': 'Tenders expected in fiscal year {year}.',
  'note.completion_unpublished':
    'The finish date has passed, but no official page says yet whether the work is finished.',
  'note.coarser': 'These are only known to be somewhere in {place}. They may be here, or elsewhere.',
  'note.unplaced':
    'Offices in this district are buying these, but DeshMap could not tell from the records where the work is. It may be outside the district.',

  'more': 'Show more',
  'loading': 'Loading more works…',
  // (also for a busy or failing server: it does not blame the reader's connection; review round 5)
  'error': 'The list could not be loaded just now. Try again in a moment.',
  'end': 'No more works here',
  // A list stops after 10 pages (the whole country's after 5) so nobody can copy all of it (card ND1).
  'ended': 'The list stops here. To see more works, choose a smaller place or a filter.',

  'empty.noOpenTenders': 'No tenders are open here right now.',
  'empty.seeParentTenders': 'See the open tenders in {place}',
  'empty.seeParent': 'See the works of {place}',
  'empty.nothing': 'No works were found here.',
  'empty.filtered': 'No works match the chosen filters.',
};
