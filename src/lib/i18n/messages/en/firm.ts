import type { Translation } from '../../core';
import type { firm as source } from '../bn/firm';

export const firm: Translation<typeof source> = {
  'meta.description': '{name}: {contracts} government contracts worth {taka}. Where it works, for which offices, and how the works stand.',
  'kind': 'Contractor',
  'address': 'Address',
  'account': 'e-GP account number',

  'stats.contracts': 'Government contracts',
  'stats.total': 'Total contract value',
  'stats.period': 'Contracts signed',
  'stats.periodValue': '{from} to {to}',
  'stats.offices': 'Offices worked for',
  'stats.districts': 'Districts',

  'debar.heading': 'Debarment list',
  'debar.debarred': 'A firm of this name is on the e-GP debarment list now.',
  'debar.nameInForce': 'A firm of this name is on the e-GP debarment list now, but it is not certain that it is this firm.',
  'debar.past': 'A firm of this name was on the e-GP debarment list before; it is not now.',
  'debar.none': 'This name was not found on the e-GP debarment list.',
  'debar.period': '{from} to {to}',
  'debar.listedBy': 'Listed by: {by}',
  'debar.matchDistrict': 'The name matches, and so does the district of the address.',
  'debar.matchName': 'Only the name matches; the district of the address does not.',
  'debar.unique': 'No other firm has this name.',
  'debar.others': { one: '{n} other firm has this name.', other: '{n} other firms have this name.' },
  'debar.note': 'The list carries no account number, so it is matched by name. This is published information, not a finding of wrongdoing.',
  'debar.entries': { one: 'The entry on the list ({n})', other: 'Every entry on the list ({n})' },
  'debar.inForce': 'In force',
  'debar.ended': 'Ended',
  'debar.listedAs': 'Listed as',
  'debar.listedAddress': 'Address on the list',
  'debar.by': 'Listed by',
  'debar.reason': 'Reason, as written',
  'debar.source': 'See the e-GP debarment list',

  'stages.heading': 'Where its contracts stand',
  'stages.note': 'Each contract by the state of its work, all years together.',
  'stages.onTime': 'Finished contracts with both dates published: {onTime} on time, {late} late.',

  'years.heading': 'Contracts year by year',
  'years.note': 'By the fiscal year the contract was signed (July to June).',

  'where.heading': 'Where it works',
  'where.note': 'By the district where each contract’s work is.',
  'where.mapLabel': 'Districts where this firm has works',
  'where.unplaced': { one: 'For {n} contract DeshMap could not tell the place of the work from the record.', other: 'For {n} contracts DeshMap could not tell the place of the work from the records.' },
  'where.more': { one: '{n} more district', other: '{n} more districts' },

  'offices.heading': 'Offices it works for',
  'offices.note': { one: 'By contract value, all years together. {n} office in all.', other: 'By contract value, all years together. {n} offices in all.' },

  'dominant.heading': 'Facts worth noticing',
  'dominant.fact': 'In fiscal year {year} this firm held {share} of the contract value of {office} ({firmContracts} of its {officeContracts} contracts).',
  'dominant.source': 'The contract the numbers come from',
  'dominant.more': { one: '{n} more year or office', other: '{n} more years or offices' },

  'works.heading': 'Works by this firm',
  'works.note': 'Works where this firm holds the largest contract, newest first.',
};
