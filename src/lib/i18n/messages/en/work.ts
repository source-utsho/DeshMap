import type { Translation } from '../../core';
import type { work as source } from '../bn/work';

export const work: Translation<typeof source> = {
  'title.original': 'Original title',
  'records.heading': 'Official records of this work',
  'party.firm': 'Firm',
  'party.office': 'Office',
  'places.heading': 'Where',

  'indicators.heading': 'Facts worth noticing',
  'indicator.single_bidder': { one: 'This tender received {n} bid.', other: 'This tender received {n} bids.' },
  'indicator.overdue': {
    one: 'The work was due to finish on {due}. {n} day later it is still not shown as completed.',
    other: 'The work was due to finish on {due}. {n} days later it is still not shown as completed.',
  },
  'indicator.far_from_estimate.more': 'The contract is {contract} against an estimate of {estimate} — {share} more.',
  'indicator.far_from_estimate.less': 'The contract is {contract} against an estimate of {estimate} — {share} less.',
  'indicator.dominant_firm': 'In fiscal year {year} one firm holds {share} of the value of this office’s {n} contracts.',
  'indicator.source': 'From record {id}',
};
