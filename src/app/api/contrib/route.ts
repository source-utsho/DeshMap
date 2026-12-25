// POST /api/contrib — a pin, a photo set, a report or an answer to "Is this the site?" for a work
// (docs/SPEC.md §8, docs/LOCATE.md method 8), or an open report: photos of no work, with its union,
// pourashava or city corporation and its road (src/lib/contrib/open-report.ts), or an answer to an
// approved open report: "this is work X" (src/lib/contrib/answer.ts). Stored as
// pending: nobody but its author and the moderators sees it until a moderator approves it.
// Works from the anonymous device identity; a signed-in account is recorded too.
//
// While people's posts are on (network step 3, C66) a pin and a site check are all it takes. Anything else is
// refused as `closed`, also from a form that was left open from before: it would be a member's post. The site
// check that goes after a post says whose it is, and is stored under nobody else.

import type { NextRequest } from 'next/server';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { checkReportText, MAX_PENDING_PER_IDENTITY, MIN_PIN_ZOOM, pinInBangladesh, roundCoord, takenWithPosts } from '@/lib/contrib/rules';
import { contributionBody } from '@/lib/contrib/bodies';
import { answerableReport, ContribError, countPending, createContribution, ownAnswer, pendingConfirm, type NewContribution } from '@/lib/contrib/store';
import { getWork, workIdOfRecord } from '@/lib/data';
import { checkOpenWhere } from '@/lib/data/open-reports';
import { json, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { parseRecordId } from '@/lib/ids/record';
import { postsLive } from '@/lib/posts/live';
import { ofAnother } from '@/lib/posts/member';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.contribIp);
  if (refused) return refused;
  const body = await readJson(request, contributionBody, 8_192);
  if (!body.ok) return body.response;
  const input = body.data;
  if (postsLive() && !takenWithPosts(input.kind)) return refuse(403, 'closed');

  // Every kind is about a work but an open report, which is about a place (and maybe a road).
  let recordId: string | null = null;
  if (input.kind !== 'open') {
    const record = parseRecordId(input.recordId);
    if (!record || !(await workIdOfRecord(record.id))) return refuse(404, 'no_such_work');
    recordId = record.id;
  }

  let item: NewContribution;
  let sameWork: string[] = [];
  if (input.kind === 'open') {
    const roadCode = input.roadCode ?? null;
    const where = await checkOpenWhere(input.placeId, roadCode);
    if (where !== 'ok') return refuse(422, where);
    const at = input.position ?? null;
    if (at && !pinInBangladesh([at.lng, at.lat])) return refuse(422, 'outside_bangladesh');
    item = {
      kind: 'open',
      photos: input.photos,
      shows: input.shows,
      placeId: input.placeId,
      roadCode,
      position: at ? { lng: roundCoord(at.lng), lat: roundCoord(at.lat), accuracy: Math.round(at.accuracy * 10) / 10 } : null,
    };
  } else if (input.kind === 'pin') {
    if (!pinInBangladesh([input.lng, input.lat])) return refuse(422, 'outside_bangladesh');
    if (input.zoom < MIN_PIN_ZOOM) return refuse(422, 'zoom_in');
    item = {
      kind: 'pin',
      lng: roundCoord(input.lng),
      lat: roundCoord(input.lat),
      zoom: Math.round(input.zoom * 10) / 10,
      accuracy: input.accuracy === undefined ? null : Math.round(input.accuracy * 10) / 10,
    };
  } else if (input.kind === 'report') {
    const text = checkReportText(input.text);
    if (!text.ok) return refuse(422, text.reason === 'empty' ? 'empty_report' : 'report_too_long');
    item = { kind: 'report', category: input.category, text: text.text };
  } else if (input.kind === 'answer') {
    // Only a report everyone can see may be answered: approved, with a photo still up.
    if (!(await answerableReport(input.openReportId))) return refuse(404, 'no_such_report');
    item = { kind: 'answer', openReportId: input.openReportId };
  } else if (input.kind === 'confirm') {
    // Only a site the work page shows may be answered about (docs/LOCATE.md method 8).
    const work = await getWork(recordId ?? input.recordId);
    const site = work?.places.find((p) => p.placeKey === input.placeKey);
    if (!work || !site) return refuse(422, 'no_such_site');
    sameWork = work.records.map((r) => r.recordId);
    item = { kind: 'confirm', placeKey: input.placeKey, answer: input.answer };
  } else {
    item = { kind: 'photos', photos: input.photos, shows: input.shows ?? null };
  }

  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  const account = await currentAccount();
  if (identity.blocked || account?.blocked) return refuse(403, 'blocked');
  if (ofAnother(request, account)) return refuse(409, 'another_member');
  for (const rule of [LIMITS.contribIdentity, LIMITS.contribIdentityDay]) {
    const limited = await limitByKey(identity.identityId, rule);
    if (limited) return limited;
  }
  const author = { identityId: identity.identityId, accountId: account?.accountId ?? null };
  if ((await countPending(author)) >= MAX_PENDING_PER_IDENTITY) return refuse(429, 'too_many_pending');
  if (item.kind === 'confirm' && (await pendingConfirm(author, sameWork, item.placeKey))) return refuse(409, 'already_answered');
  // One answer per device and report while it stands, so a count of answers is a count of people.
  if (item.kind === 'answer' && (await ownAnswer(item.openReportId, author))) return refuse(409, 'report_answered');

  try {
    const id = await createContribution({ ...author, recordId, item });
    return json({ id, status: 'pending' }, { status: 201 });
  } catch (error) {
    if (error instanceof ContribError && error.code === 'photos_not_found') return refuse(409, 'photos_not_found');
    // Two answers from one device at the same moment: the unique index of migration 145 keeps one.
    if (item.kind === 'answer' && (error as { code?: string }).code === '23505') return refuse(409, 'report_answered');
    throw error;
  }
}
