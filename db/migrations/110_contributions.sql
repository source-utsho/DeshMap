-- Citizens' contributions to a work (docs/SPEC.md §8): a pin on the site, up to four photos, or a
-- report. Everything is pending until a moderator approves or rejects it; only its author and the
-- moderators see it before that. Works are referred to by record id (docs/ARCHITECTURE.md): never a
-- foreign key into `pub`, which is rebuilt and swapped every night. Code: src/lib/contrib.

create table app.contribution (
  contribution_id  bigint generated always as identity primary key,
  kind             text not null check (kind in ('pin', 'photos', 'report')),
  -- The work's record id as the contributor saw it (any member record of the work).
  record_id        text not null check (record_id ~ '^[TCPLG]-[0-9a-f-]{1,40}$'),
  identity_id      text not null references app.identity (identity_id),
  -- Set when the author was signed in, or later when the device signs in.
  account_id       text references app.account (account_id) on delete set null,
  status           text not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected', 'removed', 'withdrawn')),
  created_at       timestamptz not null default now(),

  -- pin: where the contributor put it, and how far in they were zoomed (moderators judge by it)
  lng              double precision,
  lat              double precision,
  zoom             real,
  -- report: one category and up to 500 letters (counted as people see them; 2,000 code points at most)
  category         text,
  body             text,

  moderated_at     timestamptz,
  moderated_by     text,
  reason           text check (char_length(reason) <= 500),

  check (kind <> 'pin' or (lng between 88.0 and 92.7 and lat between 20.55 and 26.65 and zoom between 0 and 24)),
  check (kind = 'pin' or (lng is null and lat is null and zoom is null)),
  check (kind <> 'report' or (category in ('not_started', 'stopped', 'poor_quality', 'finished_well', 'wrong_info', 'other')
                               and body is not null and char_length(body) between 1 and 2000)),
  check (kind = 'report' or (category is null and body is null)),
  check (status not in ('rejected', 'removed') or reason is not null),
  check ((status = 'pending') = (moderated_at is null) or status = 'withdrawn')
);
create index contribution_pending on app.contribution (created_at, contribution_id) where status = 'pending';
create index contribution_record on app.contribution (record_id, status);
create index contribution_identity on app.contribution (identity_id, created_at desc);
create index contribution_account on app.contribution (account_id, created_at desc) where account_id is not null;
create index contribution_moderated on app.contribution (moderated_at desc, contribution_id) where status in ('approved', 'rejected', 'removed');
comment on table app.contribution is 'Pins, photo sets and reports from citizens; pending until moderated (src/lib/contrib).';

-- One uploaded photo. Uploaded first (so a slow connection sends one photo at a time), attached to
-- a contribution when the set is sent. Only the re-encoded WebP files exist on disk (under
-- $DESHMAP_DATA_DIR/uploads, random names); the original is never stored or served.
create table app.media (
  -- The id in /api/media/<id>: random, so ids cannot be walked.
  media_id         text primary key check (media_id ~ '^[A-Za-z0-9_-]{22}$'),
  identity_id      text not null references app.identity (identity_id),
  contribution_id  bigint references app.contribution (contribution_id) on delete cascade,
  position         smallint check (position between 1 and 4),
  tag              text check (tag in ('before', 'during', 'after')),
  -- One photo of an approved set taken down by a moderator; the rest stay.
  removed_at       timestamptz,
  removed_reason   text check (char_length(removed_reason) <= 500),
  -- File name below the uploads directory: random and unrelated to media_id.
  stored_name      text not null unique check (stored_name ~ '^[A-Za-z0-9_-]{2}/[A-Za-z0-9_-]{32}$'),
  width            integer not null check (width > 0),
  height           integer not null check (height > 0),
  bytes            integer not null check (bytes > 0),
  thumb_width      integer not null check (thumb_width > 0),
  thumb_height     integer not null check (thumb_height > 0),
  thumb_bytes      integer not null check (thumb_bytes > 0),
  source_type      text not null check (source_type in ('image/jpeg', 'image/png', 'image/webp')),
  source_bytes     integer not null check (source_bytes > 0),
  -- Read from the photo's metadata before it was removed (EXIF DateTimeOriginal, GPS). The place is
  -- shown to moderators only, to check the photo was taken at the work.
  captured_at      timestamptz,
  gps_lat          double precision check (gps_lat between -90 and 90),
  gps_lng          double precision check (gps_lng between -180 and 180),
  created_at       timestamptz not null default now(),
  check ((contribution_id is null) = (tag is null)),
  check ((contribution_id is null) = (position is null)),
  check ((removed_at is null) = (removed_reason is null)),
  check ((gps_lat is null) = (gps_lng is null)),
  unique (contribution_id, position)
);
create index media_contribution on app.media (contribution_id) where contribution_id is not null;
create index media_unattached on app.media (identity_id, created_at) where contribution_id is null;
comment on table app.media is 'Photos (re-encoded WebP, metadata stripped) of photo contributions.';

-- An approved pin: a P1 place of the work (docs/DATA.md §5: "citizen pin approved by a moderator").
-- The data layer reads it alongside pub.work_place (src/lib/contrib citizenPlaces). Where the point
-- falls is worked out on DeshMap's own outlines when the pin is approved.
create table app.citizen_place (
  contribution_id  bigint primary key references app.contribution (contribution_id) on delete cascade,
  record_id        text not null,
  precision        smallint not null default 1 check (precision = 1),
  source           text not null default 'citizen' check (source = 'citizen'),
  lng              double precision not null,
  lat              double precision not null,
  union_id         text,
  upazila_id       text,
  district_id      text,
  approved_at      timestamptz not null default now()
);
create index citizen_place_record on app.citizen_place (record_id);
comment on table app.citizen_place is 'P1 places of works from approved citizen pins (source = citizen).';

-- Every moderator action, and every sign-in to the console (docs/SPEC.md §8 "audit log of every
-- action"). The application only ever inserts here. No foreign keys: the log outlives what it names.
create table app.moderation_log (
  log_id           bigint generated always as identity primary key,
  at               timestamptz not null default now(),
  actor            text not null,
  action           text not null check (action in ('sign_in', 'sign_in_failed', 'sign_out', 'approve', 'reject', 'remove',
                                                   'remove_photo', 'block', 'unblock')),
  contribution_id  bigint,
  media_id         text,
  identity_id      text,
  account_id       text,
  reason           text,
  detail           jsonb not null default '{}'::jsonb
);
create index moderation_log_at on app.moderation_log (at desc, log_id desc);
create index moderation_log_contribution on app.moderation_log (contribution_id) where contribution_id is not null;
comment on table app.moderation_log is 'Append-only audit log of the moderation console.';
