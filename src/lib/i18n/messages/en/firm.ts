import type { Translation } from '../../core';
import type { firm as source } from '../bn/firm';

export const firm: Translation<typeof source> = {
  'address': 'Address',
  'stats.contracts': 'Contracts',
  'stats.total': 'Total contract value',
  'stats.ongoing': 'Under way',
  'stats.completed': 'Completed',
  'works.heading': 'Works by this firm',
};
