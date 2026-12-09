-- Requests for a correction, and replies to an indicator (docs/SPEC.md §7, /corrections).
-- Number 140 is in the contributions range (100-149, docs/ARCHITECTURE.md): the work-page session
-- was given 140-149 for this table only. Moderators read the queue (status 'new', oldest first);
-- nothing here is ever shown to anyone but its author and moderators (CLAUDE.md "User-submitted
-- content"). No name, phone or e-mail is asked for or stored.

create table app.correction_request (
  request_id   bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  -- The device that sent it (src/lib/identity), so its author can see it and a moderator can block abuse.
  identity_id  text not null references app.identity (identity_id),
  -- A record id of the work (T-, C-, P-, L-, G-), as typed or as linked; never a pub key.
  record_id    text check (record_id is null or record_id ~ '^[TCPLG]-[0-9A-Za-z-]{1,40}$'),
  indicator    text check (indicator is null or indicator in ('single_bidder', 'overdue', 'far_from_estimate', 'dominant_firm')),
  topic        text not null check (topic in ('place', 'type_or_headline', 'money_or_dates', 'firm_or_office', 'records_joined', 'indicator', 'other')),
  role         text not null check (role in ('resident', 'official', 'firm', 'journalist', 'other')),
  message      text not null check (char_length(message) between 10 and 1000),
  lang         text not null check (lang in ('bn', 'en')),
  status       text not null default 'new' check (status in ('new', 'accepted', 'rejected', 'done')),
  reviewed_at  timestamptz,
  review_note  text,
  check ((status = 'new') = (reviewed_at is null))
);

create index correction_request_queue on app.correction_request (status, created_at);
create index correction_request_identity on app.correction_request (identity_id, created_at desc);
create index correction_request_record on app.correction_request (record_id) where record_id is not null;

comment on table app.correction_request is 'Correction requests and indicator replies from /corrections; private to author and moderators.';
