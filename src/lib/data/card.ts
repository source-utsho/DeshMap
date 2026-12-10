// Turns a list of work ids into work cards: one query, in the order given. Every list in the data
// layer finds its ids with an index-only keyset scan first, then comes here — so a page costs one
// index range plus N primary-key lookups, however deep the list is.

import 'server-only';
import { sql } from '../db';
import { feedStage, undatedIsUnpublished, isPrecision, isStage, isStageKey, isValueKind, isWorkType, type Precision, type StageKey } from '../i18n/glossary';
import { keyDate } from './key-date';
import { tenderStageNow } from './tender-now';
import type { PlaceRef, WorkCardData } from './types';

/** A row a scan found: the work, and (in a place's feed) the place row that put it there. */
export interface ScanRow {
  workId: string;
  /** The place the card shows; null = the work's own most precise place. */
  placeId?: string | null;
  precision?: number | null;
  /** The feed stage from `work_place.stage`, when the scan read it; else worked out from the work. */
  stage?: string | null;
}

export interface CardRow {
  work_id: string;
  anchor_record_id: string | null;
  headline_bn: string | null;
  headline_en: string | null;
  title_en: string | null;
  title_bn: string | null;
  work_type: string | null;
  stage: string | null;
  overdue: boolean | null;
  status_published: boolean | null;
  feed_stage: string | null;
  value_taka: string | null;
  value_kind: string | null;
  closes_at: Date | null;
  stage_at: string | null;
  signed_at: string | null;
  planned_completion: string | null;
  plan_stale?: boolean | null;
  /** The overdue indicator's due date: the later of the planned completion and the status's end. */
  overdue_due?: string | null;
  status_end?: string | null;
  best_precision: number | null;
  row_precision: number | null;
  firm_id: string | null;
  firm_name: string | null;
  office_id: string | null;
  office_name: string | null;
  place_id: string | null;
  place_tier: string | null;
  place_name_bn: string | null;
  place_name_en: string | null;
  place_slug: string | null;
}

export function toCard(row: CardRow, today: string): WorkCardData {
  const built: StageKey = isStageKey(row.feed_stage)
    ? row.feed_stage
    : feedStage(
        {
          stage: isStage(row.stage) ? row.stage : 'planned',
          overdue: row.overdue,
          statusPublished: row.status_published,
          plannedCompletion: row.planned_completion,
          council: undatedIsUnpublished(row.anchor_record_id),
        },
        today,
      );
  const stage = tenderStageNow(built, row.closes_at ? row.closes_at.toISOString() : null, today);
  const precisionRaw = row.row_precision ?? row.best_precision ?? 6;
  const precision: Precision = isPrecision(precisionRaw) ? precisionRaw : 6;
  const place: PlaceRef | null =
    row.place_id && precision < 6
      ? { placeId: row.place_id, tier: row.place_tier as PlaceRef['tier'], nameBn: row.place_name_bn ?? '', nameEn: row.place_name_en ?? '', slug: row.place_slug ?? '' }
      : null;
  return {
    workId: row.work_id,
    recordId: row.anchor_record_id ?? '',
    headlineBn: row.headline_bn,
    headlineEn: row.headline_en,
    title: row.title_en ?? row.title_bn,
    workType: isWorkType(row.work_type) ? row.work_type : 'other',
    stage,
    valueTaka: row.value_taka,
    valueKind: isValueKind(row.value_kind) ? row.value_kind : null,
    keyDate: keyDate(stage, {
      closesAt: row.closes_at ? row.closes_at.toISOString() : null,
      stageAt: row.stage_at,
      signedAt: row.signed_at,
      plannedCompletion: row.planned_completion,
      overdueDue: row.overdue_due ?? null,
      statusEnd: row.status_end ?? null,
    }),
    // A council's line has no tender to wait for: "no later news" (review round 2)
    // (a council line, and since round 2 an approval or an allocation order: no tender is expected for
    // them, "no later news" is what is true)
    ...(row.plan_stale && stage === 'planned' ? { planStale: /^(L|E|R|DL)-/.test(row.anchor_record_id ?? '') ? ('council' as const) : true } : {}),
    place,
    precision: place ? precision : 6,
    firm: row.firm_id && row.firm_name ? { firmId: row.firm_id, name: row.firm_name } : null,
    office: row.office_id && row.office_name ? { officeId: row.office_id, name: row.office_name } : null,
  };
}

/** The cards for these rows, in the same order. Works that vanished (a rebuild between the scan and now) are skipped. */
export async function loadCards(rows: ScanRow[], today: string): Promise<WorkCardData[]> {
  return (await loadCardsAligned(rows, today)).filter((c): c is WorkCardData => c !== null);
}

/** The cards for these rows, one per row (null where the work is gone). */
export async function loadCardsAligned(rows: ScanRow[], today: string): Promise<(WorkCardData | null)[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.workId);
  const placeIds = rows.map((r) => r.placeId ?? null);
  const precisions = rows.map((r) => r.precision ?? null);
  const stages = rows.map((r) => r.stage ?? null);
  const found = await sql<(CardRow & { ord: string })[]>`
    select w.work_id::text as work_id, w.anchor_record_id, w.headline_bn, w.headline_en, w.title_en, w.title_bn,
           w.work_type, w.stage, w.overdue, w.status_published, r.feed_stage,
           w.value_taka::text as value_taka, w.value_kind, w.closes_at, w.stage_at::text as stage_at,
           w.signed_at::text as signed_at, w.planned_completion::text as planned_completion,
           w.plan_stale, io.detail ->> 'due' as overdue_due, w.status_end::text as status_end,
           w.best_precision, r.row_precision,
           w.firm_id::text as firm_id, f.name as firm_name, w.office_id::text as office_id, o.name as office_name,
           p.place_id, p.tier as place_tier, p.name_bn as place_name_bn, p.name_en as place_name_en, p.slug as place_slug,
           r.ord::text as ord
      from unnest(${ids}::bigint[], ${placeIds}::text[], ${precisions}::int[], ${stages}::text[])
             with ordinality as r(work_id, place_id, row_precision, feed_stage, ord)
      join pub.work w on w.work_id = r.work_id
      left join pub.firm f on f.firm_id = w.firm_id
      left join pub.office o on o.office_id = w.office_id
      left join pub.indicator io on io.work_id = w.work_id and io.code = 'overdue'
      left join pub.place p on p.place_id = coalesce(r.place_id, w.union_id, w.upazila_id, w.district_id)
     order by r.ord`;
  const out: (WorkCardData | null)[] = rows.map(() => null);
  for (const row of found) out[Number(row.ord) - 1] = toCard(row, today);
  return out;
}
