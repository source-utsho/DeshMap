import type { Translation } from '../../core';
import type { search as source } from '../bn/search';

export const search: Translation<typeof source> = {
  'placeholder': 'Find a place or work',
  'title': 'Search',
  'label': 'Place, work, tender number, firm or office',
  'submit': 'Search',
  'hint': 'Type a place, a work, a tender number, a firm or an office.',
  'hint.scripts': 'Bangla or English, old or new spelling — write it the way you know it.',
  'none': 'Nothing was found for “{q}”.',
  'none.tips': 'Check the spelling, try the name in Bangla or in English, or type a tender number.',
  'suggest': 'Did you mean',

  'group.place': 'Places',
  'group.work': 'Works',
  'group.firm': 'Firms',
  'group.office': 'Offices',
  'group.all': 'All',

  'back': 'Back to the map',
  'clear': 'Clear',
  'seeAll': 'See all results for “{q}”',
  'loading': 'Searching…',
  'results': { one: '{n} result', other: '{n} results' },
  'error': 'Could not search. Check your internet connection and try again.',
  'offline': 'No internet connection. Searching needs one.',
  'tooShort': 'Type a little more.',

  'recent.title': 'Recent searches',
  'recent.clear': 'Clear all',
  'recent.remove': 'Remove “{label}” from the list',
  'recent.note': 'This list stays on this phone only.',
  'examples.title': 'Try',
  'examples.1': 'Kapasia',
  'examples.2': 'Savar road',
  'examples.3': 'Comilla school',

  'place.openTenders': { one: '{n} open tender', other: '{n} open tenders' },
  'place.alsoWritten': 'Also written “{name}”',
  'firm.contracts': { one: '{n} contract', other: '{n} contracts' },

  'exact.tender': 'Tender number {id}',
  'exact.record': 'Record {id}',

  'intent.works': '{type} works in {place}',
  'intent.open': 'Open tenders in {place}',
  'intent.openType': 'Open {type} tenders in {place}',
  'intent.underWay': 'Works under way in {place}',
  'intent.underWayType': '{type} works under way in {place}',
  'intent.completed': 'Completed works in {place}',
  'intent.completedType': 'Completed {type} works in {place}',

  'works.count': { one: '{n} work matches', other: '{n} works match' },
  'works.countMore': 'More than {n} works match',
  'works.many': 'Many works have these words; the newest come first here. Add a place to narrow it, e.g. “{q} Kapasia”.',
  'works.order': 'Open tenders first, then works under way, planned and finished; newest first.',
  'works.more': 'More works',
  'works.prev': 'Earlier results',
  'works.page': 'Page {page}',
  // Search shows five pages of works at most (card ND1).
  'works.ended': 'There are more works. To see them, add a place or a kind of work to your search.',
  'title.matched': 'Official title',
};
