import type { Translation } from '../../core';
import type { share as source } from '../bn/share';

export const share: Translation<typeof source> = {
  'button': 'Share',
  'copied': 'Link copied.',
  'failed': 'The link could not be copied.',

  'menu.label': 'Ways to share',
  'menu.whatsapp': 'Send on WhatsApp',
  'menu.facebook': 'Share on Facebook',
  'menu.copy': 'Copy link',
  'menu.image': 'See the share picture',
  'menu.close': 'Close',
  'text': '{title} — on DeshMap',

  'card.place.fyValue': 'Value of works in fiscal year {fy}',
  'card.place.worksFy': { one: '{n} work in fiscal year {fy}', other: '{n} works in fiscal year {fy}' },
  'card.place.open': { one: '{n} tender open now', other: '{n} tenders open now' },
  'card.place.allTime': { one: '{n} work in all', other: '{n} works in all' },
  'card.firm.label': 'Contractor',
  'card.firm.figure': 'Total contract value',
  'card.firm.contracts': { one: '{n} contract', other: '{n} contracts' },
  'card.firm.years': 'signed {from} to {to}',
  'card.firm.year': 'signed in {year}',
  'card.office.label': 'Government office',
  'card.office.figure': 'Value of what it buys',
  'card.office.works': { one: '{n} work', other: '{n} works' },
};
