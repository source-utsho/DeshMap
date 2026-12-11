import type { Translation } from '../../core';
import type { loc as source } from '../bn/loc';

export const loc: Translation<typeof source> = {
  'title': 'How we know where',

  'basis.typed': 'Exact place — coordinates in the record',
  'basis.matched': 'At the named institution — matched on an open map',
  'basis.agent': 'At the named institution — chosen by two separate machine readings',
  'basis.citizen': 'Exact place — shown by a visitor, approved by a moderator',
  'basis.confirmed': 'Exact place — confirmed by visitors',
  'basis.stretch': 'On this stretch of road',

  'how.typed.title': 'The work’s title gives the coordinates (latitude and longitude); DeshMap read them and put the pin there.',
  'how.typed.description': 'The work’s description gives the coordinates (latitude and longitude); DeshMap read them and put the pin there.',
  'how.typed.many': { one: 'The record gives the coordinates of {n} place; there is a pin at it.', other: 'The record gives the coordinates of {n} places; there is a pin at each.' },
  'how.typed.record': 'The record gives the coordinates (latitude and longitude); the pin is there.',
  'how.typed.notDrawn': 'The record gives coordinates, but they are not shown as a pin: {why}.',
  'how.typed.why.shared_point': 'the same coordinates are given for works in other places, so they are probably an office’s default',
  'how.typed.why.point_on_place_centre': 'they are the exact centre of an area, not a site',
  'how.typed.why.point_far_from_named_place': 'they lie more than 2 km outside the union the record names',
  'how.typed.why.point_far_from_named_upazila': 'they lie more than 2 km outside the upazila the record names',
  'how.typed.why.coarse_point': 'at least one of them stops at the second decimal place (as 90.53 or 90.5300 do), which is good only to about 1 km',

  'how.road.cited': 'The title gives LGED road ID {code}; the line is that road in LGED’s road map: {road}.',
  'how.road.citedNoName': 'The title gives LGED road ID {code}; the line is that road in LGED’s road map.',
  'how.road.prefixNamed': 'The ID’s first five digits are the code of {place}, which the record names too.',
  'how.road.prefix': 'The ID’s first five digits are the code of {place}.',
  'how.road.upazila': 'The title gives LGED road ID {code}, but the road is not drawn ({why}). The ID’s first five digits are the code of {place}, so the work is shown there.',
  'how.road.why.not_in_map': 'the ID is not in LGED’s road map',
  'how.road.why.road_network': 'the ID covers a network of roads, not one road',
  'how.road.why.road_far_from_named_upazila': 'the mapped road lies far from that upazila',
  'how.road.why.road_code_scattered_outside_upazila': 'the ID’s pieces in the map lie far apart',
  'how.road.record': 'LGED road {code}: its name in LGED’s road map is the road the record names, and the line is that road.',
  'how.road.notDrawn.road_name_differs': 'The source links this work to LGED road {code}, but LGED’s road map gives that number to a road with another name, so no line is drawn.',
  'how.road.notDrawn.road_name_unchecked': 'The source links this work to LGED road {code}, but that road has no name in LGED’s road map to check it against, so no line is drawn.',

  'how.citizen': 'A visitor marked the place; a moderator approved it.',

  'purchase.none': 'This is a purchase; it has no building site.',
  'purchase.boughtIn': 'Bought by {office}, whose office is in {place}.',
  'purchase.bought': 'Bought by {office}.',

  'how.confirmed': { one: '{n} visitor said this is where the work is, by answering “Is this the site?” or with a photo taken within 300 m of the pin; a moderator checked it.', other: '{n} visitors said this is where the work is, by answering “Is this the site?” or with a photo taken within 300 m of the pin; a moderator checked each.' },
  'how.review': 'A visitor said the pin may not be in the right place; this is being checked.',
  'how.hidden': 'Two visitors said a pin of this work was in the wrong place; it is no longer shown.',
  'ask.link': 'Is this the site? Tell us',
  'basis.confirmedBy': { one: 'Exact place · confirmed by {n} visitor', other: 'Exact place · confirmed by {n} visitors' },
};
