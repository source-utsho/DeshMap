import type { Translation } from '../../core';
import type { map as source } from '../bn/map';

export const map: Translation<typeof source> = {
  'action.nearMe': 'Near me',
  'action.layers': 'Layers and filters',

  'home.peek.title': 'See the work in your area',
  'home.peek.summary': 'Tap “Near me”, or search for a place',
  'home.intro.heading': 'What the map shows',
  'home.intro.body': 'Every piece of government work is at a stage. The colour and the symbol tell you which.',
  'home.precision.heading': 'How exactly we know where the work is',
  'home.precision.body':
    'A pin appears only when the exact place is known. When it is not, we show the area and say so plainly.',
  'home.data.pending': 'The works are not on this map yet. They are coming soon.',
  'home.settings.heading': 'Language and appearance',

  'nearMe.locating': 'Finding where you are…',
  'nearMe.denied': 'We could not get your location. You can search for a place by name.',
  'nearMe.outside': 'You seem to be outside Bangladesh. Search for a place by name.',
  'nearMe.unsupported': 'This device cannot share its location. Search for a place by name.',
  'nearMe.found': 'The map has moved near you. Your location stays on this device.',

  'label': 'Map of Bangladesh',
  'loading': 'Loading the map…',
  'error': 'The map cannot be shown. Everything can still be read in the list below.',
  'attribution.osm': '© OpenStreetMap',
  'attribution.protomaps': 'Protomaps',
  'zoomIn': 'Zoom in',
  'zoomOut': 'Zoom out',

  'layers.soon': 'Layers and filters are coming soon.',
};
