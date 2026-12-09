import type { Translation } from '../../core';
import type { offline as source } from '../bn/offline';

export const offline: Translation<typeof source> = {
  'banner': 'Offline — showing saved information',
  'bannerSaved': 'Offline — showing information saved {when}',
  'bannerNoCopy': 'No internet connection',
  'page.title': 'This page has not been saved yet',
  'page.body':
    'There is no internet connection. Pages opened before can be read without one, but this page has not been opened on this device yet.',
  'page.home': 'Back to the map',
  'page.saved': 'Saved on this device',
  'readAloud.play': 'Read aloud',
  'readAloud.stop': 'Stop',
};
