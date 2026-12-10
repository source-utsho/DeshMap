import type { Translation } from '../../core';
import type { live as source } from '../bn/live';

export const live: Translation<typeof source> = {
  'title': 'Live map',

  'button.following': 'Following you',
  'button.heading': 'Turning with you',
  'button.free': 'Back to me',
  'backToMe': 'Back to me',

  'notice.in': 'You’re in {place}',
  'notice.probably': 'You’re probably in {place}',
  'notice.works': '{works} here',
  'notice.none': 'no works here now',
  'notice.see': 'See',
  'notice.close': 'Close',

  'rough': 'Your position is rough (± {distance})',
  'distance.m': '{n} m',
  'distance.km': '{n} km',
  'distance.near': 'very near',

  'findIt': 'Help find · {n}',
  'findIt.label': {
    one: 'The exact site of {n} work in your area is not known. Help find it.',
    other: 'The exact sites of {n} works in your area are not known. Help find them.',
  },

  'calibrate.title': 'The compass is unsure of north',
  'calibrate.body': 'Move the phone in a figure of eight',
  'calibrate.close': 'Got it',

  'denied.later': 'To allow it later, tap the sign beside the address in your browser, then turn on Location.',
  'unavailable.later': 'Try again in the open or by a window.',

  'card.in': 'You’re in {place}.',

  'settings.title': 'Live map',
  'settings.buzz': 'A light buzz when I enter a new union',
};
