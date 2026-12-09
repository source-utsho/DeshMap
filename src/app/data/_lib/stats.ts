// The live numbers of /data: how many works there are and how precisely each is placed. One scan
// of `pub.work` (about 1 s), kept in memory until the next rebuild of `pub` (src/lib/data/memo.ts).

import 'server-only';
import { memo } from '@/lib/data/memo';
import { sql } from '@/lib/db';
import { isPrecision, PRECISIONS, type Precision } from '@/lib/i18n/glossary';

export interface PrecisionShares {
  total: number;
  /** Works by their most precise place, P1 to P6, every level present (0 where none). */
  rows: { precision: Precision; works: number }[];
}

export async function precisionShares(): Promise<PrecisionShares> {
  return memo('open-data:precision-shares', async () => {
    const rows = await sql<{ p: number | null; n: number }[]>`select best_precision as p, count(*)::int as n from pub.work group by 1`;
    const byLevel = new Map<Precision, number>();
    for (const r of rows) {
      // A work with no precision recorded is not placed.
      const p: Precision = isPrecision(r.p) ? r.p : 6;
      byLevel.set(p, (byLevel.get(p) ?? 0) + r.n);
    }
    const out = PRECISIONS.map((precision) => ({ precision, works: byLevel.get(precision) ?? 0 }));
    return { total: out.reduce((s, r) => s + r.works, 0), rows: out };
  });
}
