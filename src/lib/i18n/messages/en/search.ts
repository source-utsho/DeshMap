import type { Translation } from '../../core';
import type { search as source } from '../bn/search';

export const search: Translation<typeof source> = {
  'placeholder': 'Find a place or work',
  'title': 'Search',
  'label': 'Place, work, tender number, firm or office',
  'submit': 'Search',
  'hint': 'Type a place, a work, a tender number, a firm or an office.',
  'none': 'Nothing was found for “{q}”.',
  'group.place': 'Places',
  'group.work': 'Works',
  'group.firm': 'Firms',
  'group.office': 'Offices',
};
