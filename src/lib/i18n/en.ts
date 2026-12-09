// English is a full translation, not an afterthought (docs/DESIGN.md "Words").
// The type forces every Bangla key to exist here.

import type { MessageKey } from './bn';
import type { Message } from './index';

export const en: Record<MessageKey, Message> = {
  'app.name': 'DeshMap',
  'app.tagline': 'Government work near you, on one map',
  'app.description':
    'See what the government is planning, tendering, building and has finished where you live — in plain words.',

  'home.peek.title': 'See the work in your area',
  'home.peek.summary': 'Tap “Near me”, or search for a place',
  'home.intro.heading': 'What the map shows',
  'home.intro.body': 'Every piece of government work is at a stage. The colour and the symbol tell you which.',
  'home.precision.heading': 'How exactly we know where the work is',
  'home.precision.body':
    'A pin appears only when the exact place is known. When it is not, we show the area and say so plainly.',
  'home.data.pending': 'The works are not on this map yet. They are coming soon.',
  'home.settings.heading': 'Language and appearance',

  'action.nearMe': 'Near me',
  'action.search': 'Search',
  'action.layers': 'Layers and filters',
  'action.close': 'Close',
  'action.retry': 'Try again',
  'action.follow': 'Follow',
  'action.share': 'Share',
  'action.seeAll': 'See all',
  'action.howWorkedOut': 'How this is worked out',
  'action.viewSource': 'See the official page',

  'search.placeholder': 'Find a place or work',
  'search.soon': 'Search is coming soon.',
  'layers.soon': 'Layers and filters are coming soon.',

  'nearMe.locating': 'Finding where you are…',
  'nearMe.denied': 'We could not get your location. You can search for a place by name.',
  'nearMe.outside': 'You seem to be outside Bangladesh. Search for a place by name.',
  'nearMe.unsupported': 'This device cannot share its location. Search for a place by name.',
  'nearMe.found': 'The map has moved near you. Your location stays on this device.',

  'sheet.handle': 'Raise or lower the panel',
  'sheet.stop.peek': 'Small',
  'sheet.stop.half': 'Half',
  'sheet.stop.full': 'Full screen',
  'sheet.region': 'Information panel',

  'map.label': 'Map of Bangladesh',
  'map.loading': 'Loading the map…',
  'map.error': 'The map cannot be shown. Everything can still be read in the list below.',
  'map.attribution.osm': '© OpenStreetMap',
  'map.attribution.protomaps': 'Protomaps',
  'map.zoomIn': 'Zoom in',
  'map.zoomOut': 'Zoom out',

  'lang.switch': 'Change language',
  'lang.bn': 'বাংলা',
  'lang.en': 'English',
  'theme.switch': 'Change appearance',
  'theme.auto': 'Same as device',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'offline.banner': 'Offline — showing saved information',
  'offline.bannerNoCopy': 'No internet connection',
  'offline.page.title': 'This page has not been saved yet',
  'offline.page.body':
    'There is no internet connection. Pages opened before can be read without one, but this page has not been opened on this device yet.',
  'offline.page.home': 'Back to the map',
  'toast.dismiss': 'Dismiss message',

  'money.notPublished': 'Amount not published',
  'money.kind.estimate': 'Estimated cost',
  'money.kind.contract': 'Contract value',
  'money.kind.allocation': 'Allocation',
  'date.notPublished': 'Date not published',
  'timeline.notPublished': 'Not published',
  'count.works': { one: '{n} work', other: '{n} works' },
  'synced.at': 'Last checked: {when}',

  'compare.thisPlace': 'This place',
  'compare.parent': 'Typical for the area above',
  'compare.national': 'Typical for the country',
  'compare.perPerson': 'per person',

  'indicator.disclaimer': 'This is a fact from published data, not a finding of wrongdoing.',

  'empty.noOpenTenders': 'There are no open tenders in this union right now.',
  'empty.seeUpazila': 'See the works of the upazila',

  'notFound.title': 'Page not found',
  'notFound.body': 'The address may be wrong, or the page may have been removed.',
  'notFound.home': 'Back to the map',

  'styleguide.title': 'Design reference',
  'styleguide.intro':
    'Every DeshMap component, in every state. The works, amounts and dates here are samples, not real data.',
  'styleguide.sample': 'Sample',
};
