// The bar of the check "tender works with no office" (reconcile.ts, card K0).
//
// A tender with no plan and no award names no office; etl.fill_tender_office finds it from other
// tenders sharing its own keys. What is left is mostly new tenders whose annual plan the warehouse
// has not collected yet: on 23 Dec 2026 6.3% of December's tender works, 1.3% of November's, and
// 0.1% of works older than 90 days. A count bar (1,000 until K0) fails on that lag as tenders grow,
// so the bar is two shares:
//   - all tender works: at most 0.75% (0.42% on 23 Dec 2026, 0.52% before K0);
//     the ceiling a broken office join (up to every work) or a lost etl.fill_tender_office
//     (1.3%: 2,693 of 208,686 works have a tender and neither a plan nor a contract) breaks;
//   - works whose tender was published more than 90 days ago, where the plan lag no longer
//     explains a missing office: at most 0.25% (0.10% on 23 Dec 2026).
export const NO_OFFICE_MAX_SHARE = 0.0075;
export const NO_OFFICE_OLD_MAX_SHARE = 0.0025;
export const NO_OFFICE_OLD_DAYS = 90;

export type NoOfficeCounts = { works: number; noOffice: number; oldWorks: number; oldNoOffice: number };

const share = (n: number, of: number) => (of > 0 ? n / of : 0);

export function noOfficeOk(c: NoOfficeCounts): boolean {
  if (c.works <= 0) return false; // no tender works at all is a broken build, not a pass
  return share(c.noOffice, c.works) <= NO_OFFICE_MAX_SHARE && share(c.oldNoOffice, c.oldWorks) <= NO_OFFICE_OLD_MAX_SHARE;
}

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const num = (n: number) => n.toLocaleString('en-US');

export function noOfficeText(c: NoOfficeCounts): string {
  return `${num(c.noOffice)} of ${num(c.works)} (${pct(share(c.noOffice, c.works))}); older than ${NO_OFFICE_OLD_DAYS} days ${num(c.oldNoOffice)} of ${num(c.oldWorks)} (${pct(share(c.oldNoOffice, c.oldWorks))})`;
}

export const noOfficeBar = `≤ ${pct(NO_OFFICE_MAX_SHARE)}; older than ${NO_OFFICE_OLD_DAYS} days ≤ ${pct(NO_OFFICE_OLD_MAX_SHARE)}`;
