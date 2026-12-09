import type { Translation } from '../../core';
import type { place as source } from '../bn/place';

export const place: Translation<typeof source> = {
  'compare.thisPlace': 'This place',
  'compare.parent': 'Typical for the area above',
  'compare.national': 'Typical for the country',
  'compare.perPerson': 'per person',

  'stats.works': 'Works',
  'stats.taka': 'Total value',
  'stats.worksFy': 'Works this fiscal year',
  'stats.takaFy': 'Value this fiscal year',
  'stats.fy': 'Fiscal year {year}',
  'children.heading': 'Places inside',
};
