// English is a full translation, not an afterthought (docs/DESIGN.md "Words").
// The type asks for every Bangla key of the namespace, and nothing else.

import type { Translation } from '../../core';
import type { common as source } from '../bn/common';

export const common: Translation<typeof source> = {
  'app.name': 'DeshMap',
  'app.tagline': 'Government work near you, on one map',
  'app.description':
    'See what the government is planning, tendering, building and has finished where you live — in plain words.',

  'action.close': 'Close',
  'action.retry': 'Try again',
  'action.follow': 'Follow',
  'action.share': 'Share',
  'action.seeAll': 'See all',
  'action.search': 'Search',
  'action.viewSource': 'See the official page',
  'action.back': 'Back',

  'nav.backToMap': 'Back to the map',
  'nav.home': 'Go to the DeshMap map',
  'nav.about': 'About DeshMap',
  'nav.data': 'Sources',
  'nav.corrections': 'Report a mistake',
  'nav.more': 'More about DeshMap',
  'nav.privacy': 'Privacy',
  'nav.terms': 'Terms of use',
  'legal.beforeSend': 'By sending, you accept these rules:',

  'sheet.handle': 'Raise or lower the panel',
  'sheet.stop.peek': 'Small',
  'sheet.stop.half': 'Half',
  'sheet.stop.full': 'Full screen',
  'sheet.region': 'Information panel',

  'theme.switch': 'Change appearance',
  'theme.auto': 'Same as device',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'toast.dismiss': 'Dismiss message',

  'count.works': { one: '{n} work', other: '{n} works' },
  'synced.at': 'Last checked: {when}',
  'place.trail': 'Place',
  'recordId': 'Record id',

  'page.kind.work': 'Government work',
  'page.kind.place': 'Place',
  'page.kind.firm': 'Contractor',
  'page.kind.office': 'Government buying office',
  'page.record': 'This page is made from the public record.',
  'page.record.office': 'This page is made from the public record. This office does not run it.',
  'page.record.firm': 'This page is made from the public record. This firm does not run it.',
  'page.followers': { one: '{n} follower', other: '{n} followers' },
  'page.actions': 'Follow or share this page',

  'stub.title': 'This page is being built',
  'stub.body': 'The full page is coming soon. What is ready now is shown below.',

  'error.title': 'This page could not be shown',
  'error.body': 'Something did not work. Try again, or go back to the map.',
  'error.offline': 'There is no internet connection, and this part has not been saved on this device yet. Try again once you are back online.',
  'error.retry': 'Try again',
  'error.home': 'Back to the map',
  'error.part': 'This could not be opened. Check the internet connection and tap again.',
  'notFound.title': 'Page not found',
  'notFound.body': 'The address may be wrong, or the page may have been removed.',
  'notFound.home': 'Back to the map',
  'notFound.search': 'Search by name or number: a place, a work, a tender number',
  'notFound.searchButton': 'Search',

  'styleguide.title': 'Design reference',
  'styleguide.intro':
    'Every DeshMap component, in every state. The works, amounts and dates here are samples, not real data.',
  'styleguide.sample': 'Sample',
};
