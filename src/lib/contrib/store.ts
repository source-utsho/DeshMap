// Contributions in the database (db/migrations/110_contributions.sql): writing them, reading them
// for their author, for everyone once approved, and for the moderators. Every function takes the
// database as its last argument (the shared pool by default), so the integration tests run them
// against deshmap_test.
//
// Visibility (CLAUDE.md): an item is seen by everyone only when approved; before that only by its
// author (the same device identity, or the same signed-in account) and by moderators.
//
// Every kind is about one work (record_id) except an open report (kind 'open', migration 144):
// photos of no work, about a union, pourashava or city corporation and, when the phone was on one,
// an LGED road. Its type tap is public with it (it is what the report says it shows); the exact
// position its author may attach is for moderators only and is cleared at their decision.
//
// An answer (kind 'answer', migration 145) is about a work too: it says an approved open report's
// photos are of that work (record_id), and names the report (open_report_id). It is not listed with
// the work's own contributions: the work page shows the report's photos instead (reportsAnsweredFor).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import type { ConfirmAnswer, SiteVote } from './confirm';
import { photoYesVotes } from './confirm';
import { openReportAccess } from './open-report';
import { isPhotoShows, type PhotoShows } from './photo-shows';
import type { ContributionKind, ContributionStatus, PhotoTag, ReportCategory } from './rules';

export class ContribError extends Error {
  constructor(readonly code: 'photos_not_found' | 'not_found' | 'wrong_status') {
    super(`contrib: ${code}`);
    this.name = 'ContribError';
  }
}

export interface Author {
  identityId: string | null;
  accountId: string | null;
}

export interface ContributionPhoto {
  mediaId: string;
  position: number;
  tag: PhotoTag;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  capturedAt: string | null;
  removed: boolean;
}

export interface Contribution {
  id: string;
  kind: ContributionKind;
  /** The work's record; null only for an open report, which is about no work. */
  recordId: string | null;
  status: ContributionStatus;
  createdAt: string;
  moderatedAt: string | null;
  /** Why it was not published or taken down (shown to its author). */
  reason: string | null;
  /** accuracy: metres, when the pin is the phone's own position ("Pin it here"). */
  pin: { lng: number; lat: number; zoom: number; accuracy: number | null } | null;
  report: { category: ReportCategory; text: string } | null;
  /** "Is this the site?" (docs/LOCATE.md method 8): the site's key and the answer. */
  confirm: { placeKey: string; answer: ConfirmAnswer } | null;
  /** An open report: what its photos show, its place (union, pourashava, city corporation) and road. */
  open: { shows: PhotoShows | null; placeId: string; roadCode: string | null } | null;
  /** An answer to an open report: which report (the work it names is recordId). */
  answer: { openReportId: string } | null;
  photos: ContributionPhoto[];
}

/** What a moderator sees on top: who sent it, and the photo's own time and place. */
export interface QueueItem extends Contribution {
  identityId: string;
  accountId: string | null;
  displayName: string | null;
  authorBlocked: boolean;
  authorCounts: { pending: number; approved: number; rejected: number };
  photoGps: Record<string, { lat: number; lng: number } | null>;
  /** What the author tapped the photos show (moderators only: not on Contribution, which authors and pages see). */
  photoShows: PhotoShows | null;
  /** The exact position the author chose to attach to an open report (moderators only; cleared at the decision). */
  openPosition: { lng: number; lat: number; accuracy: number | null } | null;
  moderatedBy: string | null;
}

export interface CitizenPlace {
  contributionId: string;
  recordId: string;
  precision: 1;
  source: 'citizen';
  lng: number;
  lat: number;
  unionId: string | null;
  upazilaId: string | null;
  districtId: string | null;
  approvedAt: string;
}

export interface PlaceOfPoint {
  unionId: string | null;
  upazilaId: string | null;
  districtId: string | null;
}

export type Locate = (lng: number, lat: number) => Promise<PlaceOfPoint>;

/** The pins of a work (any member record id) with their site keys: for the photo-yes check at approval. */
export type SitesOf = (recordId: string) => Promise<{ placeKey: string; at: [number, number] }[]>;

type Row = {
  contribution_id: string;
  kind: ContributionKind;
  record_id: string | null;
  status: ContributionStatus;
  created_at: Date;
  moderated_at: Date | null;
  reason: string | null;
  lng: number | null;
  lat: number | null;
  zoom: number | null;
  category: ReportCategory | null;
  body: string | null;
  place_key: string | null;
  answer: ConfirmAnswer | null;
  accuracy_m: number | null;
  photo_shows: string | null;
  place_id: string | null;
  road_code: string | null;
  open_report_id: string | null;
};

type MediaRow = {
  media_id: string;
  contribution_id: string;
  position: number;
  tag: PhotoTag;
  width: number;
  height: number;
  thumb_width: number;
  thumb_height: number;
  captured_at: Date | null;
  removed_at: Date | null;
  gps_lat: number | null;
  gps_lng: number | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

async function photosOf(ids: string[], db: Sql): Promise<Map<string, MediaRow[]>> {
  const out = new Map<string, MediaRow[]>();
  if (!ids.length) return out;
  const rows = await db<MediaRow[]>`
    select media_id, contribution_id::text as contribution_id, position, tag, width, height, thumb_width, thumb_height,
           captured_at, removed_at, gps_lat, gps_lng
      from app.media where contribution_id = any(${ids}::bigint[]) order by contribution_id, position`;
  for (const r of rows) {
    const list = out.get(r.contribution_id) ?? [];
    list.push(r);
    out.set(r.contribution_id, list);
  }
  return out;
}

function toPhoto(m: MediaRow): ContributionPhoto {
  return {
    mediaId: m.media_id,
    position: m.position,
    tag: m.tag,
    width: m.width,
    height: m.height,
    thumbWidth: m.thumb_width,
    thumbHeight: m.thumb_height,
    capturedAt: iso(m.captured_at),
    removed: m.removed_at !== null,
  };
}

function toContribution(r: Row, media: MediaRow[] | undefined, { withRemovedPhotos }: { withRemovedPhotos: boolean }): Contribution {
  return {
    id: r.contribution_id,
    kind: r.kind,
    recordId: r.record_id,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    moderatedAt: iso(r.moderated_at),
    reason: r.reason,
    pin: r.kind === 'pin' && r.lng !== null && r.lat !== null ? { lng: r.lng, lat: r.lat, zoom: Number(r.zoom), accuracy: r.accuracy_m === null ? null : Number(r.accuracy_m) } : null,
    report: r.kind === 'report' && r.category && r.body !== null ? { category: r.category, text: r.body } : null,
    confirm: r.kind === 'confirm' && r.place_key && r.answer ? { placeKey: r.place_key, answer: r.answer } : null,
    open: r.kind === 'open' && r.place_id ? { shows: isPhotoShows(r.photo_shows) ? r.photo_shows : null, placeId: r.place_id, roadCode: r.road_code } : null,
    answer: r.kind === 'answer' && r.open_report_id ? { openReportId: r.open_report_id } : null,
    photos: (media ?? []).map(toPhoto).filter((p) => withRemovedPhotos || !p.removed),
  };
}

// photo_shows is read for every kind but only an open report's is put on a Contribution (toContribution).
const COLUMNS = (db: Sql) =>
  db`contribution_id::text as contribution_id, kind, record_id, status, created_at, moderated_at, reason, lng, lat, zoom, category, body, place_key, answer, accuracy_m, photo_shows, place_id, road_code,
     open_report_id::text as open_report_id`;

/** The kinds that carry photos (app.media). */
const WITH_PHOTOS = new Set<ContributionKind>(['photos', 'open']);

/* ───────────────────────── writing ───────────────────────── */

export interface NewMedia {
  mediaId: string;
  identityId: string;
  storedName: string;
  width: number;
  height: number;
  bytes: number;
  thumbWidth: number;
  thumbHeight: number;
  thumbBytes: number;
  sourceType: string;
  sourceBytes: number;
  capturedAt: Date | null;
  gps: { lat: number; lng: number } | null;
}

export async function insertMedia(m: NewMedia, db: Sql = defaultSql): Promise<void> {
  await db`
    insert into app.media (media_id, identity_id, stored_name, width, height, bytes, thumb_width, thumb_height, thumb_bytes,
                           source_type, source_bytes, captured_at, gps_lat, gps_lng)
    values (${m.mediaId}, ${m.identityId}, ${m.storedName}, ${m.width}, ${m.height}, ${m.bytes}, ${m.thumbWidth}, ${m.thumbHeight},
            ${m.thumbBytes}, ${m.sourceType}, ${m.sourceBytes}, ${m.capturedAt}, ${m.gps?.lat ?? null}, ${m.gps?.lng ?? null})`;
}

/** Photos this device uploaded and has not sent yet (a cap stops uploads piling up). */
export async function countUnattached(identityId: string, db: Sql = defaultSql): Promise<number> {
  const [row] = await db<{ n: number }[]>`
    select count(*)::int as n from app.media where identity_id = ${identityId} and contribution_id is null and created_at > now() - interval '1 day'`;
  return row.n;
}

/** Items of this author waiting for a moderator. */
export async function countPending(author: Author, db: Sql = defaultSql): Promise<number> {
  const [row] = await db<{ n: number }[]>`
    select count(*)::int as n from app.contribution
     where status = 'pending' and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})`;
  return row.n;
}

export type NewContribution =
  | { kind: 'pin'; lng: number; lat: number; zoom: number; accuracy?: number | null }
  | { kind: 'confirm'; placeKey: string; answer: ConfirmAnswer }
  | { kind: 'photos'; photos: { mediaId: string; tag: PhotoTag }[]; shows?: PhotoShows | null }
  | { kind: 'report'; category: ReportCategory; text: string }
  | {
      kind: 'open';
      photos: { mediaId: string; tag: PhotoTag }[];
      shows: PhotoShows;
      placeId: string;
      roadCode: string | null;
      position: { lng: number; lat: number; accuracy: number } | null;
    }
  | { kind: 'answer'; openReportId: string };

/**
 * Stores a contribution as pending. A photo set (or an open report) takes the device's own uploads
 * that are not yet part of anything; if one of them is not, nothing is stored (ContribError
 * 'photos_not_found'). `recordId` is the work's record, null for an open report.
 */
export async function createContribution(input: { identityId: string; accountId: string | null; recordId: string | null; item: NewContribution }, db: Sql = defaultSql): Promise<string> {
  const { identityId, accountId, item } = input;
  const recordId = item.kind === 'open' ? null : input.recordId;
  const point = item.kind === 'pin' ? { lng: item.lng, lat: item.lat, accuracy: item.accuracy ?? null } : item.kind === 'open' ? item.position : null;
  return db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    if (item.kind === 'photos' || item.kind === 'open') {
      const ids = item.photos.map((p) => p.mediaId);
      const found = await tx<{ media_id: string }[]>`
        select media_id from app.media where media_id = any(${ids}) and identity_id = ${identityId} and contribution_id is null for update`;
      if (found.length !== ids.length) throw new ContribError('photos_not_found');
    }
    const [row] = await tx<{ id: string }[]>`
      insert into app.contribution (kind, record_id, identity_id, account_id, lng, lat, zoom, accuracy_m, category, body, place_key, answer, photo_shows,
                                    place_id, road_code, open_report_id)
      values (${item.kind}, ${recordId}, ${identityId}, ${accountId},
              ${point?.lng ?? null}, ${point?.lat ?? null}, ${item.kind === 'pin' ? item.zoom : null}, ${point?.accuracy ?? null},
              ${item.kind === 'report' ? item.category : null}, ${item.kind === 'report' ? item.text : null},
              ${item.kind === 'confirm' ? item.placeKey : null}, ${item.kind === 'confirm' ? item.answer : null},
              ${item.kind === 'photos' || item.kind === 'open' ? (item.shows ?? null) : null},
              ${item.kind === 'open' ? item.placeId : null}, ${item.kind === 'open' ? item.roadCode : null},
              ${item.kind === 'answer' ? item.openReportId : null})
      returning contribution_id::text as id`;
    if (item.kind === 'photos' || item.kind === 'open') {
      for (const [i, p] of item.photos.entries()) {
        await tx`update app.media set contribution_id = ${row.id}, position = ${i + 1}, tag = ${p.tag} where media_id = ${p.mediaId}`;
      }
    }
    return row.id;
  });
}

/** The author takes back an item a moderator has not looked at yet. */
export async function withdrawOwn(contributionId: string, author: Author, db: Sql = defaultSql): Promise<boolean> {
  const result = await db`
    update app.contribution set status = 'withdrawn',
           -- an open report's attached position goes with it (a pin's position is the item itself)
           lng = case when kind = 'open' then null else lng end,
           lat = case when kind = 'open' then null else lat end,
           accuracy_m = case when kind = 'open' then null else accuracy_m end
     where contribution_id = ${contributionId} and status = 'pending'
       and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})`;
  return result.count === 1;
}

/* ───────────────────────── reading ───────────────────────── */

/** The author's own items, newest first (not the withdrawn ones). For /me. */
export async function listOwn(author: Author, options: { limit?: number } = {}, db: Sql = defaultSql): Promise<Contribution[]> {
  if (!author.identityId && !author.accountId) return [];
  const rows = await db<Row[]>`
    select ${COLUMNS(db)} from app.contribution
     where status <> 'withdrawn' and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})
     order by created_at desc, contribution_id desc
     limit ${options.limit ?? 50}`;
  const media = await photosOf(rows.map((r) => r.contribution_id), db);
  return rows.map((r) => toContribution(r, media.get(r.contribution_id), { withRemovedPhotos: true }));
}

/**
 * What a work page shows: every approved item of its records (photos a moderator took down left
 * out), and the viewer's own items still waiting, marked as such by their status. Answers to open
 * reports are not among them: the page shows the reports they name (reportsAnsweredFor).
 */
export async function listForRecords(recordIds: string[], author: Author, db: Sql = defaultSql): Promise<{ approved: Contribution[]; ownPending: Contribution[] }> {
  if (!recordIds.length) return { approved: [], ownPending: [] };
  const rows = await db<Row[]>`
    select ${COLUMNS(db)} from app.contribution
     where record_id = any(${recordIds}) and kind <> 'answer'
       and (status = 'approved'
            or (status = 'pending' and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})))
     order by coalesce(moderated_at, created_at) desc, contribution_id desc
     limit 200`;
  const media = await photosOf(rows.filter((r) => WITH_PHOTOS.has(r.kind)).map((r) => r.contribution_id), db);
  const all = rows.map((r) => toContribution(r, media.get(r.contribution_id), { withRemovedPhotos: false }));
  return { approved: all.filter((c) => c.status === 'approved'), ownPending: all.filter((c) => c.status === 'pending') };
}

/** Approved pins of these records: P1 places (docs/DATA.md §5), for the data layer and the map. */
export async function citizenPlacesForRecords(recordIds: string[], db: Sql = defaultSql): Promise<CitizenPlace[]> {
  if (!recordIds.length) return [];
  const rows = await db<{ contribution_id: string; record_id: string; lng: number; lat: number; union_id: string | null; upazila_id: string | null; district_id: string | null; approved_at: Date }[]>`
    select contribution_id::text as contribution_id, record_id, lng, lat, union_id, upazila_id, district_id, approved_at
      from app.citizen_place where record_id = any(${recordIds}) order by approved_at desc`;
  return rows.map((r) => ({
    contributionId: r.contribution_id,
    recordId: r.record_id,
    precision: 1,
    source: 'citizen',
    lng: r.lng,
    lat: r.lat,
    unionId: r.union_id,
    upazilaId: r.upazila_id,
    districtId: r.district_id,
    approvedAt: r.approved_at.toISOString(),
  }));
}

/* ───────────────────────── open reports ───────────────────────── */

/** An approved open report as a road or place lists it. */
export interface OpenReportItem {
  id: string;
  shows: PhotoShows | null;
  placeId: string;
  roadCode: string | null;
  approvedAt: string;
  /** Its first photo still up (a report all of whose photos were taken down is not listed). */
  photo: ContributionPhoto;
}

// Listed only while at least one of its photos is up: a report without its photos says nothing.
const OPEN_LISTED = (db: Sql) => db`
  c.kind = 'open' and c.status = 'approved'
  and exists (select 1 from app.media m where m.contribution_id = c.contribution_id and m.removed_at is null)`;

/** Approved open reports of a union, pourashava or city corporation, newest approval first, and how many in all. */
export async function listOpenReports(placeId: string, options: { limit?: number } = {}, db: Sql = defaultSql): Promise<{ items: OpenReportItem[]; total: number }> {
  const rows = await db<{ contribution_id: string; photo_shows: string | null; place_id: string; road_code: string | null; moderated_at: Date; total: number }[]>`
    select c.contribution_id::text as contribution_id, c.photo_shows, c.place_id, c.road_code, c.moderated_at, count(*) over ()::int as total
      from app.contribution c
     where c.place_id = ${placeId} and ${OPEN_LISTED(db)}
     order by c.moderated_at desc, c.contribution_id desc
     limit ${options.limit ?? 5}`;
  const media = await photosOf(rows.map((r) => r.contribution_id), db);
  const items: OpenReportItem[] = [];
  for (const r of rows) {
    const first = (media.get(r.contribution_id) ?? []).find((m) => m.removed_at === null);
    if (first) items.push({ id: r.contribution_id, shows: isPhotoShows(r.photo_shows) ? r.photo_shows : null, placeId: r.place_id, roadCode: r.road_code, approvedAt: r.moderated_at.toISOString(), photo: toPhoto(first) });
  }
  return { items, total: rows[0]?.total ?? 0 };
}

/** What a road tile (/api/roads) carries of a road's approved open reports: the newest few and how many. */
export interface RoadReports {
  reports: { id: string; shows: PhotoShows | null; date: string }[];
  reportsTotal: number;
}

/** Per road code: its approved open reports, newest first, at most `perRoad` each. */
export async function openReportsOnRoads(codes: string[], perRoad: number, db: Sql = defaultSql): Promise<Map<string, RoadReports>> {
  const out = new Map<string, RoadReports>();
  if (!codes.length) return out;
  const rows = await db<{ road_code: string; contribution_id: string; photo_shows: string | null; date: string; total: number }[]>`
    select road_code, contribution_id, photo_shows, date, total from (
      select c.road_code, c.contribution_id::text as contribution_id, c.photo_shows, (c.moderated_at at time zone 'Asia/Dhaka')::date::text as date,
             row_number() over (partition by c.road_code order by c.moderated_at desc, c.contribution_id desc) as i,
             count(*) over (partition by c.road_code)::int as total
        from app.contribution c
       where c.road_code = any(${codes}) and ${OPEN_LISTED(db)}) r
     where i <= ${perRoad}
     order by road_code, i`;
  for (const r of rows) {
    let road = out.get(r.road_code);
    if (!road) out.set(r.road_code, (road = { reports: [], reportsTotal: r.total }));
    road.reports.push({ id: r.contribution_id, shows: isPhotoShows(r.photo_shows) ? r.photo_shows : null, date: r.date });
  }
  return out;
}

/**
 * One open report for its own page, with who may see it (src/lib/contrib/open-report.ts
 * openReportAccess): null when there is none or the viewer may not see it. Photos taken down are
 * left out for everyone but moderators.
 */
export async function getOpenReport(id: string, viewer: Author & { isAdmin: boolean }, db: Sql = defaultSql): Promise<{ report: Contribution; isAuthor: boolean } | null> {
  const [row] = await db<(Row & { identity_id: string; account_id: string | null })[]>`
    select ${COLUMNS(db)}, identity_id, account_id from app.contribution where contribution_id = ${id} and kind = 'open'`;
  if (!row) return null;
  const isAuthor = (viewer.identityId !== null && row.identity_id === viewer.identityId) || (viewer.accountId !== null && row.account_id === viewer.accountId);
  if (openReportAccess({ status: row.status, isAuthor, isAdmin: viewer.isAdmin }) === 'none') return null;
  const media = await photosOf([row.contribution_id], db);
  return { report: toContribution(row, media.get(row.contribution_id), { withRemovedPhotos: viewer.isAdmin }), isAuthor };
}

/* ───────────────────────── answers to open reports ───────────────────────── */

/** Whether an open report may be answered: approved, with at least one photo up (as listed everywhere). */
export async function answerableReport(id: string, db: Sql = defaultSql): Promise<boolean> {
  const [row] = await db<{ ok: boolean }[]>`select exists (select 1 from app.contribution c where c.contribution_id = ${id} and ${OPEN_LISTED(db)}) as ok`;
  return row?.ok === true;
}

/** This author's answer to a report that still stands (waiting or published): one per device and report. */
export async function ownAnswer(openReportId: string, author: Author, db: Sql = defaultSql): Promise<{ id: string; status: 'pending' | 'approved'; recordId: string } | null> {
  if (!author.identityId && !author.accountId) return null;
  const [row] = await db<{ id: string; status: 'pending' | 'approved'; record_id: string }[]>`
    select contribution_id::text as id, status, record_id from app.contribution
     where kind = 'answer' and open_report_id = ${openReportId} and status in ('pending', 'approved')
       and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})
     order by created_at desc limit 1`;
  return row ? { id: row.id, status: row.status, recordId: row.record_id } : null;
}

/** A report's approved answers, oldest approval first: the record each names and when it was approved. */
export async function answersOfReport(openReportId: string, db: Sql = defaultSql): Promise<{ id: string; recordId: string; approvedAt: string }[]> {
  const rows = await db<{ id: string; record_id: string; moderated_at: Date }[]>`
    select contribution_id::text as id, record_id, moderated_at from app.contribution
     where kind = 'answer' and open_report_id = ${openReportId} and status = 'approved'
     order by moderated_at, contribution_id
     limit 200`;
  return rows.map((r) => ({ id: r.id, recordId: r.record_id, approvedAt: r.moderated_at.toISOString() }));
}

/** An open report some citizen said is of this work, as the work page lists it. */
export interface AnsweredReport {
  id: string;
  shows: PhotoShows | null;
  /** When the first approved answer naming this work was approved. */
  answeredAt: string;
  /** Its photos still up. */
  photos: ContributionPhoto[];
}

/**
 * The approved open reports with an approved answer naming one of these records (a work's member
 * records), newest answer first. Only reports still listed (approved, a photo up) are returned.
 */
export async function reportsAnsweredFor(recordIds: string[], options: { limit?: number } = {}, db: Sql = defaultSql): Promise<AnsweredReport[]> {
  if (!recordIds.length) return [];
  const rows = await db<{ contribution_id: string; photo_shows: string | null; answered_at: Date }[]>`
    select c.contribution_id::text as contribution_id, c.photo_shows, min(a.moderated_at) as answered_at
      from app.contribution a join app.contribution c on c.contribution_id = a.open_report_id
     where a.kind = 'answer' and a.status = 'approved' and a.record_id = any(${recordIds}) and ${OPEN_LISTED(db)}
     group by c.contribution_id, c.photo_shows
     order by answered_at desc, c.contribution_id desc
     limit ${options.limit ?? 10}`;
  const media = await photosOf(rows.map((r) => r.contribution_id), db);
  return rows.map((r) => ({
    id: r.contribution_id,
    shows: isPhotoShows(r.photo_shows) ? r.photo_shows : null,
    answeredAt: r.answered_at.toISOString(),
    photos: (media.get(r.contribution_id) ?? []).filter((m) => m.removed_at === null).map(toPhoto),
  }));
}

export interface MediaForServing {
  storedName: string;
  identityId: string;
  accountId: string | null;
  contributionStatus: ContributionStatus | null;
  removed: boolean;
}

export async function mediaForServing(mediaId: string, db: Sql = defaultSql): Promise<MediaForServing | null> {
  const [row] = await db<{ stored_name: string; identity_id: string; account_id: string | null; status: ContributionStatus | null; removed_at: Date | null }[]>`
    select m.stored_name, m.identity_id, c.account_id, c.status, m.removed_at
      from app.media m left join app.contribution c using (contribution_id)
     where m.media_id = ${mediaId}`;
  return row ? { storedName: row.stored_name, identityId: row.identity_id, accountId: row.account_id, contributionStatus: row.status, removed: row.removed_at !== null } : null;
}

/* ───────────────────────── moderation ───────────────────────── */

async function decorate(rows: (Row & { identity_id: string; account_id: string | null; display_name: string | null; identity_blocked: boolean; account_blocked: boolean | null; moderated_by: string | null })[], db: Sql): Promise<QueueItem[]> {
  const media = await photosOf(rows.filter((r) => WITH_PHOTOS.has(r.kind)).map((r) => r.contribution_id), db);
  const identities = [...new Set(rows.map((r) => r.identity_id))];
  const counts = new Map<string, QueueItem['authorCounts']>();
  if (identities.length) {
    const stats = await db<{ identity_id: string; pending: number; approved: number; rejected: number }[]>`
      select identity_id,
             count(*) filter (where status = 'pending')::int as pending,
             count(*) filter (where status = 'approved')::int as approved,
             count(*) filter (where status in ('rejected', 'removed'))::int as rejected
        from app.contribution where identity_id = any(${identities}) group by identity_id`;
    for (const s of stats) counts.set(s.identity_id, { pending: s.pending, approved: s.approved, rejected: s.rejected });
  }
  return rows.map((r) => {
    const m = media.get(r.contribution_id) ?? [];
    return {
      ...toContribution(r, m, { withRemovedPhotos: true }),
      identityId: r.identity_id,
      accountId: r.account_id,
      displayName: r.display_name,
      authorBlocked: r.identity_blocked || Boolean(r.account_blocked),
      authorCounts: counts.get(r.identity_id) ?? { pending: 0, approved: 0, rejected: 0 },
      photoShows: isPhotoShows(r.photo_shows) ? r.photo_shows : null,
      openPosition: r.kind === 'open' && r.lng !== null && r.lat !== null ? { lng: r.lng, lat: r.lat, accuracy: r.accuracy_m === null ? null : Number(r.accuracy_m) } : null,
      photoGps: Object.fromEntries(m.map((p) => [p.media_id, p.gps_lat !== null && p.gps_lng !== null ? { lat: p.gps_lat, lng: p.gps_lng } : null])),
      moderatedBy: r.moderated_by,
    };
  });
}

const QUEUE_COLUMNS = (db: Sql) => db`
  c.contribution_id::text as contribution_id, c.kind, c.record_id, c.status, c.created_at, c.moderated_at, c.reason, c.lng, c.lat, c.zoom,
  c.category, c.body, c.place_key, c.answer, c.accuracy_m, c.photo_shows, c.place_id, c.road_code, c.open_report_id::text as open_report_id, c.identity_id, c.account_id, c.moderated_by, a.display_name, i.blocked_at is not null as identity_blocked,
  a.blocked_at is not null as account_blocked`;

/** Waiting items, oldest first (docs/SPEC.md §8). `after` continues from the last id shown. */
export async function listQueue(options: { limit?: number; afterId?: string | null } = {}, db: Sql = defaultSql): Promise<QueueItem[]> {
  const rows = await db`
    select ${QUEUE_COLUMNS(db)}
      from app.contribution c join app.identity i using (identity_id) left join app.account a on a.account_id = c.account_id
     where c.status = 'pending' ${options.afterId ? db`and c.contribution_id > ${options.afterId}` : db``}
     order by c.created_at, c.contribution_id
     limit ${options.limit ?? 20}`;
  return decorate(rows as unknown as Parameters<typeof decorate>[0], db);
}

export async function countQueue(db: Sql = defaultSql): Promise<number> {
  const [row] = await db<{ n: number }[]>`select count(*)::int as n from app.contribution where status = 'pending'`;
  return row.n;
}

/** Items already decided, newest decision first: `approved` (to take down), or all decided. */
export async function listDecided(options: { status?: 'approved' | 'decided'; limit?: number; beforeId?: string | null } = {}, db: Sql = defaultSql): Promise<QueueItem[]> {
  const statuses = options.status === 'approved' ? ['approved'] : ['approved', 'rejected', 'removed'];
  const rows = await db`
    select ${QUEUE_COLUMNS(db)}
      from app.contribution c join app.identity i using (identity_id) left join app.account a on a.account_id = c.account_id
     where c.status = any(${statuses}) ${options.beforeId ? db`and c.contribution_id < ${options.beforeId}` : db``}
     order by c.contribution_id desc
     limit ${options.limit ?? 20}`;
  return decorate(rows as unknown as Parameters<typeof decorate>[0], db);
}

export type LogAction = 'sign_in' | 'sign_in_failed' | 'sign_out' | 'approve' | 'reject' | 'remove' | 'remove_photo' | 'block' | 'unblock' | 'correction';

export interface LogEntry {
  actor: string;
  action: LogAction;
  contributionId?: string | null;
  mediaId?: string | null;
  identityId?: string | null;
  accountId?: string | null;
  reason?: string | null;
  detail?: Record<string, string | number | boolean | null>;
}

export async function logAction(e: LogEntry, db: Sql = defaultSql): Promise<void> {
  await db`
    insert into app.moderation_log (actor, action, contribution_id, media_id, identity_id, account_id, reason, detail)
    values (${e.actor}, ${e.action}, ${e.contributionId ?? null}, ${e.mediaId ?? null}, ${e.identityId ?? null}, ${e.accountId ?? null},
            ${e.reason ?? null}, ${db.json(e.detail ?? {})})`;
}

export interface LogRow extends Required<Omit<LogEntry, 'detail'>> {
  id: string;
  at: string;
  detail: Record<string, unknown>;
  recordId: string | null;
}

export async function listLog(options: { limit?: number; beforeId?: string | null } = {}, db: Sql = defaultSql): Promise<LogRow[]> {
  const rows = await db<{ log_id: string; at: Date; actor: string; action: LogAction; contribution_id: string | null; media_id: string | null; identity_id: string | null; account_id: string | null; reason: string | null; detail: Record<string, unknown>; record_id: string | null }[]>`
    select l.log_id::text as log_id, l.at, l.actor, l.action, l.contribution_id::text as contribution_id, l.media_id, l.identity_id, l.account_id,
           l.reason, l.detail, c.record_id
      from app.moderation_log l left join app.contribution c on c.contribution_id = l.contribution_id
     ${options.beforeId ? db`where l.log_id < ${options.beforeId}` : db``}
     order by l.log_id desc
     limit ${options.limit ?? 50}`;
  return rows.map((r) => ({
    id: r.log_id,
    at: r.at.toISOString(),
    actor: r.actor,
    action: r.action,
    contributionId: r.contribution_id,
    mediaId: r.media_id,
    identityId: r.identity_id,
    accountId: r.account_id,
    reason: r.reason,
    detail: r.detail,
    recordId: r.record_id,
  }));
}

export type ModerationAction = 'approve' | 'reject' | 'remove';

/**
 * A moderator's decision, written with its log entry in one transaction. Approve and reject take
 * a pending item; remove takes down an approved one. Approving a pin makes it a P1 place of the
 * work (app.citizen_place); removing it takes the place away again.
 */
export async function moderate(
  input: { contributionId: string; action: ModerationAction; reason: string | null; actor: string; sitesOf?: SitesOf },
  locate: Locate,
  db: Sql = defaultSql,
): Promise<void> {
  const { contributionId, action, reason, actor } = input;
  // Where the pin falls is read before the transaction: it is a read of `pub`, which may live elsewhere.
  const [peek] = await db<{ kind: string; record_id: string | null; lng: number | null; lat: number | null }[]>`select kind, record_id, lng, lat from app.contribution where contribution_id = ${contributionId}`;
  if (!peek) throw new ContribError('not_found');
  const place = action === 'approve' && peek.kind === 'pin' && peek.lng !== null && peek.lat !== null ? await locate(peek.lng, peek.lat) : null;
  // A photo taken within 300 m of one of the work's pins counts as a yes for it (docs/LOCATE.md
  // method 8). Its GPS is forgotten at this decision, so the distance is worked out now.
  let photoVotes: { placeKey: string; distanceM: number }[] = [];
  if (action === 'approve' && peek.kind === 'photos' && peek.record_id && input.sitesOf) {
    const gps = await db<{ gps_lng: number; gps_lat: number }[]>`
      select gps_lng, gps_lat from app.media where contribution_id = ${contributionId} and gps_lat is not null and gps_lng is not null and removed_at is null`;
    if (gps.length) photoVotes = photoYesVotes(gps.map((g) => [g.gps_lng, g.gps_lat]), await input.sitesOf(peek.record_id));
  }

  await db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    const [c] = await tx<{ status: ContributionStatus; kind: ContributionKind; record_id: string | null; identity_id: string; account_id: string | null; lng: number | null; lat: number | null }[]>`
      select status, kind, record_id, identity_id, account_id, lng, lat from app.contribution where contribution_id = ${contributionId} for update`;
    if (!c) throw new ContribError('not_found');
    const from = action === 'remove' ? 'approved' : 'pending';
    if (c.status !== from) throw new ContribError('wrong_status');
    const to: ContributionStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'removed';
    await tx`update app.contribution set status = ${to}, moderated_at = now(), moderated_by = ${actor}, reason = ${action === 'approve' ? null : reason}
              where contribution_id = ${contributionId}`;
    if (action === 'approve' && c.kind === 'pin' && c.record_id && c.lng !== null && c.lat !== null) {
      await tx`insert into app.citizen_place (contribution_id, record_id, lng, lat, union_id, upazila_id, district_id)
               values (${contributionId}, ${c.record_id}, ${c.lng}, ${c.lat}, ${place?.unionId ?? null}, ${place?.upazilaId ?? null}, ${place?.districtId ?? null})`;
    }
    if (action === 'remove') await tx`delete from app.citizen_place where contribution_id = ${contributionId}`;
    for (const v of photoVotes) {
      await tx`insert into app.site_photo_vote (contribution_id, record_id, place_key, distance_m)
               values (${contributionId}, ${c.record_id}, ${v.placeKey}, ${v.distanceM}) on conflict do nothing`;
    }
    // The photos' own place served the decision; it is not kept after it (forgetDecidedGps).
    await tx`update app.media set gps_lat = null, gps_lng = null where contribution_id = ${contributionId} and gps_lat is not null`;
    // So did the position attached to an open report.
    if (c.kind === 'open') await tx`update app.contribution set lng = null, lat = null, accuracy_m = null where contribution_id = ${contributionId}`;
    await logAction(
      { actor, action, contributionId, identityId: c.identity_id, accountId: c.account_id, reason: action === 'approve' ? null : reason, detail: { kind: c.kind, recordId: c.record_id, from: c.status, to, ...(photoVotes.length ? { photoYes: photoVotes.map((v) => v.placeKey).join(' ') } : {}) } },
      tx,
    );
  });
}

/**
 * Clears the place stored in photos whose set is no longer waiting. A phone photo's position often
 * says where its author lives; moderators need it only to judge "inside the work's place or N km
 * away", before they decide (review round 1, 9 Dec 2026: it was kept for ever and backed up).
 * Called on each decision and by the worker's hourly housekeeping (purgeMedia), which also
 * catches sets withdrawn or rejected by a block.
 */
export async function forgetDecidedGps(db: Sql = defaultSql): Promise<number> {
  const r = await db`
    update app.media m set gps_lat = null, gps_lng = null
      from app.contribution c
     where m.contribution_id = c.contribution_id and c.status <> 'pending' and (m.gps_lat is not null or m.gps_lng is not null)`;
  // The same for the exact position attached to an open report (withdrawn ones too).
  const open = await db`
    update app.contribution set lng = null, lat = null, accuracy_m = null
     where kind = 'open' and status <> 'pending' and (lng is not null or lat is not null)`;
  return r.count + open.count;
}

/** Takes one photo of a set off the site (the rest of the set stays as it is). */
export async function removePhoto(input: { mediaId: string; reason: string; actor: string }, db: Sql = defaultSql): Promise<void> {
  await db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    const [m] = await tx<{ contribution_id: string | null; identity_id: string; removed_at: Date | null }[]>`
      select contribution_id::text as contribution_id, identity_id, removed_at from app.media where media_id = ${input.mediaId} for update`;
    if (!m || !m.contribution_id) throw new ContribError('not_found');
    if (m.removed_at) throw new ContribError('wrong_status');
    await tx`update app.media set removed_at = now(), removed_reason = ${input.reason} where media_id = ${input.mediaId}`;
    await logAction({ actor: input.actor, action: 'remove_photo', contributionId: m.contribution_id, mediaId: input.mediaId, identityId: m.identity_id, reason: input.reason }, tx);
  });
}

/**
 * Blocks (or unblocks) a device identity and the accounts it contributed under. A blocked author
 * reads everything and changes nothing; their waiting items are rejected with the same reason, so
 * a flood leaves the queue with one action. Returns how many waiting items were rejected.
 */
export async function setBlocked(input: { identityId: string; block: boolean; reason: string | null; actor: string }, db: Sql = defaultSql): Promise<number> {
  const { identityId, block, reason, actor } = input;
  return db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    const [identity] = await tx<{ identity_id: string }[]>`select identity_id from app.identity where identity_id = ${identityId} for update`;
    if (!identity) throw new ContribError('not_found');
    const accounts = (await tx<{ account_id: string }[]>`
      select distinct account_id from app.contribution where identity_id = ${identityId} and account_id is not null`).map((r) => r.account_id);
    let rejected = 0;
    if (block) {
      const why = reason ?? 'blocked';
      await tx`update app.identity set blocked_at = now(), block_reason = ${why} where identity_id = ${identityId}`;
      if (accounts.length) await tx`update app.account set blocked_at = now(), block_reason = ${why} where account_id = any(${accounts}) and blocked_at is null`;
      const gone = await tx<{ id: string }[]>`
        update app.contribution set status = 'rejected', moderated_at = now(), moderated_by = ${actor}, reason = ${why}
         where status = 'pending' and (identity_id = ${identityId} or account_id = any(${accounts}))
        returning contribution_id::text as id`;
      rejected = gone.length;
      for (const g of gone) await logAction({ actor, action: 'reject', contributionId: g.id, identityId, reason: why, detail: { because: 'blocked' } }, tx);
    } else {
      await tx`update app.identity set blocked_at = null, block_reason = null where identity_id = ${identityId}`;
      if (accounts.length) await tx`update app.account set blocked_at = null, block_reason = null where account_id = any(${accounts})`;
    }
    await logAction({ actor, action: block ? 'block' : 'unblock', identityId, reason, detail: { accounts: accounts.length, rejected } }, tx);
    return rejected;
  });
}

export interface BlockedAuthor {
  identityId: string;
  blockedAt: string;
  reason: string;
}

export async function listBlocked(db: Sql = defaultSql): Promise<BlockedAuthor[]> {
  const rows = await db<{ identity_id: string; blocked_at: Date; block_reason: string }[]>`
    select identity_id, blocked_at, block_reason from app.identity where blocked_at is not null order by blocked_at desc limit 200`;
  return rows.map((r) => ({ identityId: r.identity_id, blockedAt: r.blocked_at.toISOString(), reason: r.block_reason }));
}

/* ───────────────────────── housekeeping (the worker) ───────────────────────── */

/**
 * Files that nobody may see any more: uploads never sent (after a day), photos of withdrawn,
 * rejected or removed items and photos taken down (after 30 days, so a moderator can still look
 * back). The rows of sent items stay for the record; the uploads never sent go entirely.
 */
export async function filesToPurge(now: Date = new Date(), db: Sql = defaultSql): Promise<{ unattached: { mediaId: string; storedName: string }[]; decided: { mediaId: string; storedName: string }[] }> {
  const unattached = await db<{ media_id: string; stored_name: string }[]>`
    select media_id, stored_name from app.media where contribution_id is null and created_at < ${now}::timestamptz - interval '1 day'`;
  const decided = await db<{ media_id: string; stored_name: string }[]>`
    select m.media_id, m.stored_name from app.media m join app.contribution c using (contribution_id)
     where (c.status in ('withdrawn', 'rejected', 'removed') and coalesce(c.moderated_at, c.created_at) < ${now}::timestamptz - interval '30 days')
        or (m.removed_at is not null and m.removed_at < ${now}::timestamptz - interval '30 days')`;
  return {
    unattached: unattached.map((r) => ({ mediaId: r.media_id, storedName: r.stored_name })),
    decided: decided.map((r) => ({ mediaId: r.media_id, storedName: r.stored_name })),
  };
}

export async function deleteUnattached(mediaIds: string[], db: Sql = defaultSql): Promise<void> {
  if (mediaIds.length) await db`delete from app.media where media_id = any(${mediaIds}) and contribution_id is null`;
}

/* ───────────────────────── site answers (docs/LOCATE.md method 8) ───────────────────────── */

/** Every counted answer about these records' sites (app.site_vote): approved answers and photo yeses. */
export async function siteVotes(recordIds: string[], db: Sql = defaultSql): Promise<SiteVote[]> {
  if (!recordIds.length) return [];
  const rows = await db<{ place_key: string; person: string; answer: ConfirmAnswer; via: 'answer' | 'photo'; contribution_id: string; at: Date }[]>`
    select place_key, person, answer, via, contribution_id::text as contribution_id, at
      from app.site_vote where record_id = any(${recordIds})`;
  return rows.map((r) => ({ placeKey: r.place_key, person: r.person, answer: r.answer, via: r.via, at: r.at.toISOString(), contributionId: r.contribution_id }));
}

/** The author's own answer about a site still waiting for a moderator (one at a time per site). */
export async function pendingConfirm(author: Author, recordIds: string[], placeKey: string, db: Sql = defaultSql): Promise<boolean> {
  if (!recordIds.length) return false;
  const [row] = await db<{ n: number }[]>`
    select count(*)::int as n from app.contribution
     where kind = 'confirm' and status = 'pending' and record_id = any(${recordIds}) and place_key = ${placeKey}
       and (identity_id = ${author.identityId ?? ''} or account_id = ${author.accountId ?? ''})`;
  return row.n > 0;
}

/** Is the gate of method 8 open (app.loc_gate citizen_confirm)? Closed when the row is missing. */
export async function confirmGateOpen(db: Sql = defaultSql): Promise<boolean> {
  const [row] = await db<{ enabled: boolean }[]>`select enabled from app.loc_gate where method = 'citizen_confirm'`;
  return row?.enabled === true;
}

export interface SiteInQuestion {
  recordId: string;
  placeKey: string;
  yes: number;
  no: number;
  notSure: number;
  outcome: 'review' | 'disputed';
  lastAt: string;
}

/**
 * Sites with an approved "no" (docs/LOCATE.md: one no -> review, two -> the pin is hidden), newest
 * first: the moderators' list of sites to look at again. Counted per record answered about; the
 * work page counts across a work's records.
 */
export async function sitesInQuestion(options: { limit?: number } = {}, db: Sql = defaultSql): Promise<SiteInQuestion[]> {
  const rows = await db<{ record_id: string; place_key: string; n_yes: number; n_no: number; n_not_sure: number; outcome: 'review' | 'disputed'; last_at: Date }[]>`
    select r.record_id, t.place_key, t.n_yes, t.n_no, t.n_not_sure, t.outcome, t.last_at
      from (select distinct record_id from app.site_vote where answer = 'no') r
      cross join lateral app.site_tally(array[r.record_id]) t
     where t.outcome in ('review', 'disputed')
     order by t.last_at desc
     limit ${options.limit ?? 100}`;
  return rows.map((r) => ({ recordId: r.record_id, placeKey: r.place_key, yes: r.n_yes, no: r.n_no, notSure: r.n_not_sure, outcome: r.outcome, lastAt: r.last_at.toISOString() }));
}
