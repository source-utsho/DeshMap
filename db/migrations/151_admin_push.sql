-- The moderators' daily queue alert (card 3b, docs/SPEC.md §8): once a day, when /admin has items
-- waiting, one Web Push message to each browser a moderator switched it on in (/admin). It rides
-- on the push of migration 150 (the same VAPID keys and service worker); a row here is a browser's
-- subscription, often the very one it uses for follow alerts, kept apart because it is not a
-- device identity's: it is switched on behind the moderator sign-in. Range 150-199: follow and push.
-- The endpoint is a capability URL of the push service: kept only to send to, never shown or logged.

create table app.admin_push (
  admin_push_id  bigint generated always as identity primary key,
  endpoint       text not null unique check (endpoint ~ '^https?://' and length(endpoint) <= 1024),
  p256dh         text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth           text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$'),
  lang           text not null default 'bn' check (lang in ('bn', 'en')),
  -- The moderator sign-in label that switched it on (app.admin_session.label), for the log only.
  label          text not null check (char_length(label) between 1 and 60),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  last_sent_at   timestamptz,
  -- Sends that failed in a row; gone (404, 410) deletes at once, ten failures too (src/lib/push/admin.ts).
  failures       integer not null default 0
);
comment on table app.admin_push is 'Browsers that get the moderators'' daily queue alert (worker job queue-alert).';
