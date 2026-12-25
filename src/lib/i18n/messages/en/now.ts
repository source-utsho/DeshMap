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

  // People's posts among them (network step 3, card 13); the lines above stay as they are while posts are off.
  'posts.chip': 'People’s posts',
  // One line each on a phone: the chip under them stays where the finger is.
  'posts.intro': 'The record and people’s posts, newest first.',
  'posts.only': 'People’s own words, not the record.',
  'posts.none': 'No posts here in the last 30 days.',
  'posts.none.following': 'No posts about what you follow in the last 30 days.',
  'posts.older': 'Earlier posts, back to 180 days',
  'posts.end': 'Those are all the posts here from the last 180 days.',
  'posts.end.none': 'None in the last 180 days either.',
  'posts.ended': 'Nothing older is shown here. If there are older posts, they are under “People’s posts”.',
  'posts.ended.open': 'See people’s posts',
  // After a post from the feed, when this list does not hold it.
  'posts.where': 'Your post is on the page “{page}”.',
  'posts.where.see': 'See your post',

  // Pages to follow (card C6): every reason is a number from the record, never a count of people.
  'suggest.all': 'See all',
  'suggest.close': 'Close',
  'suggest.kind.place': 'Place',
  'suggest.kind.office': 'Government buying office',
  'suggest.kind.firm': 'Contractor',
  'suggest.kind.work': 'Government work',
  'suggest.group.place': 'Places',
  'suggest.group.office': 'Offices',
  'suggest.group.firm': 'Firms',
  'suggest.group.work': 'Works under way',
  'suggest.why.place': { one: '{n} work in the record', other: '{n} works in the record' },
  'suggest.why.office.upazila': { one: 'Buys {n} work in this upazila', other: 'Buys {n} works in this upazila' },
  'suggest.why.office.city': { one: 'Buys {n} work in this city corporation', other: 'Buys {n} works in this city corporation' },
  'suggest.why.office.district': { one: 'Buys {n} work in this district', other: 'Buys {n} works in this district' },
  'suggest.why.office.division': { one: 'Buys {n} work in this division', other: 'Buys {n} works in this division' },
  'suggest.why.office.country': { one: 'Buys {n} work across the country', other: 'Buys {n} works across the country' },
  'suggest.why.firm.upazila': { one: '{n} contract in this upazila', other: '{n} contracts in this upazila' },
  'suggest.why.firm.city': { one: '{n} contract in this city corporation', other: '{n} contracts in this city corporation' },
  'suggest.why.firm.district': { one: '{n} contract in this district', other: '{n} contracts in this district' },
  'suggest.why.firm.division': { one: '{n} contract in this division', other: '{n} contracts in this division' },
  'suggest.why.firm.country': { one: '{n} contract across the country', other: '{n} contracts across the country' },
  'suggest.why.work.contract': 'Under way · contract {taka}',
  'suggest.why.work.estimate': 'Under way · estimated cost {taka}',
  'suggest.why.work.allocation': 'Under way · allocated {taka}',
  'suggest.why.work.value': 'Under way · {taka}',

  'join.lead': 'Join, and your area and what you follow go with you to any phone.',
  'join.button': 'Join',
  'join.done': 'You are signed in.',
};
