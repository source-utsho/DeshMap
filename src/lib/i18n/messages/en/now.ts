import type { Translation } from '../../core';
import type { now as source } from '../bn/now';

export const now: Translation<typeof source> = {
  rail: 'Feed',
  'tab.label': 'Feed views',
  'tab.now': 'Now',
  'tab.all': 'All works',

  'heading.place': 'New in {place}',
  'heading.country': 'New across the country',
  'heading.following': 'New in what you follow',
  intro: 'From the record, the last 30 days: new tenders, contracts signed, end dates passed. Newest first.',
  back: 'Back to the map',

  'reach.label': 'How wide',
  'reach.union': 'Union',
  'reach.upazila': 'Upazila',
  'reach.district': 'District',
  'reach.country': 'Country',

  'following.chip': 'Following',
  'following.pages': 'Pages to follow',
  'following.empty': 'You do not follow anything yet. Tap “Follow” on the page of a place, a work, an office or a firm, and its news comes here.',
  'following.none': 'Nothing new in the record for what you follow in the last 30 days.',
  mark: 'You follow',

  'kind.tender': 'New tender',
  'kind.signed': 'Contract signed',
  'kind.due': 'End date passed',
  'say.tender': 'The tender for this work was published on {date}.',
  'say.signed': 'The contract for this work was signed on {date}.',
  'say.due': 'The contract’s end date was {date}. The record does not show the work as finished.',

  'fold.tender': { one: 'On {date} this office published the tender for {n} work.', other: 'On {date} this office published tenders for {n} works.' },
  'fold.signed': { one: 'On {date} the contract for {n} work of this office was signed.', other: 'On {date} the contracts for {n} works of this office were signed.' },
  'fold.due': {
    one: 'The contract of {n} work of this office had its end date on {date}. The record does not show it as finished.',
    other: 'The contracts of {n} works of this office had their end date on {date}. The record does not show them as finished.',
  },
  'fold.open': { one: 'See {n} work', other: 'See the {n} works' },
  'fold.close': 'Fold away',

  more: 'Show more',
  older: 'Older',
  'older.heading': 'Earlier news, back to 180 days',
  end: 'That is everything in the record here for the last 180 days.',
  ended: 'Nothing older is shown here.',

  thin: 'The record has little that is new here in the last 30 days.',
  'wider.upazila': 'See the whole upazila',
  'wider.district': 'See the whole district',
  'wider.country': 'See the whole country',
  fallback: 'From the wider area: {place}',

  loading: 'Loading what is new…',
  error: 'Could not load the feed.',
  retry: 'Try again',
};
