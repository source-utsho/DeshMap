import type { Translation } from '../../core';
import type { story as source } from '../bn/story';

export const story: Translation<typeof source> = {
  'title': 'Works as stories',

  'rail.label': 'Views',
  'rail.stories': 'Stories',
  'rail.map': 'Map',
  'rail.camera': 'Camera',

  'pane.heading.place': 'Government works in {place}',
  'pane.heading.country': 'Government works across the country',
  'pane.intro': 'Tap a work to see it step by step: what, where, how much, who.',
  'pane.loading': 'The works are on their way…',
  'pane.error': 'The works could not be fetched.',
  'pane.retry': 'Try again',
  'pane.empty': 'No works to show here.',
  'pane.more': 'More works',
  'pane.back': 'Back to the map',

  'camera.coming.title': 'The camera view is coming',
  'camera.coming.body': 'Soon you will point your phone’s camera and see the government works around you. Until then, see today’s list.',
  'camera.coming.list': 'See today’s list',

  'label': 'Story of a work: {headline}',
  'part.what': 'What and where',
  'part.money': 'The money',
  'part.timeline': 'What happened when',
  'part.who': 'Who does it, for whom',
  'part.photos': 'Photos from people',
  'part.where': 'How we know where',
  'progress': 'Part {n}/{total}',
  'progress.label': 'Part {n} of {total}',

  'nav.prev': 'Previous',
  'nav.next': 'Next',
  'nav.prevWork': 'Previous work',
  'nav.nextWork': 'Next work',
  'nav.close': 'Close the story',
  'nav.page': 'Full page',
  'title.more': 'Full title',
  'title.less': 'Shorter title',

  'nav.last': 'The last part of this work.',

  'money.none': 'No amount has been published.',
  'money.both': 'The contract is {share} {direction} the estimate.',
  'money.less': 'below',
  'money.more': 'above',
  'money.same': 'The contract is about the same as the estimate.',
  'money.explain.estimate': 'Estimate: what the office expected the work to cost before it began.',
  'money.explain.contract': 'Contract: the price the firm was given the work for.',
  'money.explain.allocation': 'Allocation: the public money set aside for this work.',

  'who.firm': 'The firm doing the work',
  'who.firm.none': 'No firm has been named yet.',
  'who.office': 'The office that gave the work',
  'who.office.none': 'No office has been named.',
  'who.office.works': { one: 'The records hold {n} work of this office', other: 'The records hold {n} works of this office' },
  'who.firm.works': { one: 'The records hold {n} contract of this firm', other: 'The records hold {n} contracts of this firm' },

  'photos.note': 'People sent these photos; a moderator looked at them before they were shown.',

  'where.basis.text': 'The record’s own text names {placeOf}; that is where the place comes from.',
  'where.basis.officeText': 'The record’s text names {placeOf}, which is also the district of the office that gave the work; no closer place could be read from it.',
  'where.basis.lot': 'The tender’s lot gives the place as {place}.',
  'where.basis.road': 'The record gives LGED road ID {code}. Its first five digits are the code of {placeOf}, so the work is shown there; the road’s line is not drawn.',
  'where.basis.roadNoCode': 'The record gives an LGED road ID whose first five digits are the code of {placeOf}, so the work is shown there. The road’s line is not drawn.',
  'where.basis.office': 'No place for the work could be read from the record. The place shown is that of the office that gave it ({place}), not one read for the work itself.',
  'where.basis.territory': 'No place for the work could be read from the record. Nearly all of the office’s works whose place is known are in {placeIn}, so this one is shown there too; it may be elsewhere.',
  'where.basis.portal': 'The work was published on a local council’s own website; the place ({place}) comes from that website.',

};
