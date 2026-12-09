import type { Translation } from '../../core';
import type { office as source } from '../bn/office';

export const office: Translation<typeof source> = {
  'meta.description': '{name}: {works}, worth {taka} in all. What it buys, which firms it gives work to, and where the works are.',
  'kind': 'Government buying office',
  'ministry': 'Ministry',
  'organization': 'Organisation',
  'district': 'District of the office',
  'address': 'Address',

  'stats.works': 'Works bought',
  'stats.total': 'Total value',
  'stats.contracts': 'Contracts',
  'stats.contractTaka': 'Total contract value',

  'stages.heading': 'Where its works stand',
  'stages.note': 'All years together.',

  'years.heading': 'Works year by year',
  'years.note': 'Fiscal years run July to June: the year the work was planned, else the year of its contract or tender.',

  'firms.heading': 'Firms it uses most',
  'firms.note': { one: 'By contract value, all years together. {n} firm in all.', other: 'By contract value, all years together. {n} firms in all.' },
  'firms.none': 'No contracts of this office are recorded.',

  'where.heading': 'Where its works are',
  'where.note': 'By the district where each work is. An office in one district can buy work in another.',
  'where.mapLabel': 'Districts where this office has works',
  'where.unplaced': { one: 'For {n} work DeshMap could not tell the place from the record.', other: 'For {n} works DeshMap could not tell the place from the records.' },
  'where.more': { one: '{n} more district', other: '{n} more districts' },

  'dominant.heading': 'Facts worth noticing',
  'dominant.fact': 'In fiscal year {year}, {firm} held {share} of this office’s contract value ({firmContracts} of {officeContracts} contracts).',
  'dominant.source': 'The contract the numbers come from',
  'dominant.more': { one: '{n} more year or firm', other: '{n} more years or firms' },

  'works.heading': 'Works bought by this office',
  'works.note': 'Latest change first.',
};
