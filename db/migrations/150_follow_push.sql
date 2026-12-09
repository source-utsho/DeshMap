-- Follow and alerts (docs/SPEC.md §9). Numbers 150-199 belong to this feature
-- (docs/ARCHITECTURE.md "app schema"). Never edit this file once applied; add a new one.
--
-- A visitor's follows live on their device (src/lib/follow/device.ts) and nowhere else. A row here
-- exists only for a device that turned on alerts (the worker has to know what to watch for it) or,
-- once accounts exist, for a person who signed in. Nothing in this schema names a person.

-- What a device (identity) or an account follows.
create table app.follow (
  identity_id  text not null references app.identity (identity_id) on delete cascade,
  kind         text not null check (kind in ('place', 'work', 'firm')),
  -- A place id ("U-166"), the work's record id ("T-1048576"), or a firm id ("1040383"): ids that
  -- survive the nightly rebuild of pub (CLAUDE.md "Layout"), never a pub surrogate key.
  target_id    text not null check (target_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  created_at   timestamptz not null default now(),
  -- The account this follow belongs to while its device is signed in. Accounts are built by the
  -- contributions feature; until then this stays null. No foreign key: that table is theirs.
  account_id   text check (account_id is null or length(account_id) between 1 and 64),
  primary key (identity_id, kind, target_id)
);
-- An account follows an item once, whichever of its devices followed it.
create unique index follow_account_target on app.follow (account_id, kind, target_id) where account_id is not null;
-- The worker: who follows this target.
create index follow_target on app.follow (kind, target_id);
comment on table app.follow is 'Server-side follows: devices with alerts on, and signed-in accounts (src/lib/follow/store.ts).';

-- A browser's Web Push subscription. The endpoint is a capability URL of the push service: it is
-- kept only to send to, never shown or logged.
create table app.push_subscription (
  subscription_id  bigint generated always as identity primary key,
  endpoint         text not null unique check (endpoint ~ '^https?://' and length(endpoint) <= 1024),
  p256dh           text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth             text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$'),
  identity_id      text not null references app.identity (identity_id) on delete cascade,
  -- The language the notifications are written in: the one the device used when it subscribed.
  lang             text not null default 'bn' check (lang in ('bn', 'en')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_sent_at     timestamptz,
  -- Sends that failed in a row (network, 5xx). A subscription the push service says is gone (404,
  -- 410) is deleted at once; one that keeps failing is deleted after a number of tries.
  failures         integer not null default 0
);
create index push_subscription_identity on app.push_subscription (identity_id);
comment on table app.push_subscription is 'Web Push subscriptions (src/lib/push); one per browser.';

-- What the worker last saw of each target someone with alerts follows, so that after a refresh it
-- can tell what is new. The first look at a target is only remembered: nothing before it is news.
create table app.watch_target (
  kind              text not null check (kind in ('place', 'work', 'firm')),
  target_id         text not null,
  -- For a work: its feed stage when last seen (src/lib/i18n/glossary.ts StageKey).
  stage             text,
  first_checked_at  timestamptz not null default now(),
  checked_at        timestamptz not null default now(),
  primary key (kind, target_id)
);

-- Items already seen for a target: the open tenders of a place, the contracts of a firm.
create table app.watch_seen (
  kind        text not null,
  target_id   text not null,
  -- A record id: the tender ("T-…") or the contract ("C-…").
  item_id     text not null,
  seen_at     timestamptz not null default now(),
  primary key (kind, target_id, item_id),
  foreign key (kind, target_id) references app.watch_target (kind, target_id) on delete cascade
);
create index watch_seen_seen_at on app.watch_seen (seen_at);

-- What the worker found new for a target after a refresh. Shared by everyone following it; each
-- follower's digest takes the events after their own last one.
create table app.follow_event (
  event_id    bigint generated always as identity primary key,
  kind        text not null check (kind in ('place', 'work', 'firm')),
  target_id   text not null,
  event       text not null check (event in ('new_tender', 'stage_change', 'new_contract')),
  -- The tender or contract record id; for a stage change, the work's record id.
  item_id     text not null,
  -- What the notification says about it: headlines, dates, the stages before and after.
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index follow_event_target on app.follow_event (kind, target_id, event_id);
create index follow_event_created on app.follow_event (created_at);

-- One row per digest notification: claimed ('sending') before it is sent, then marked.
create table app.push_log (
  push_id          bigint generated always as identity primary key,
  identity_id      text not null references app.identity (identity_id) on delete cascade,
  kind             text not null check (kind in ('place', 'work', 'firm')),
  target_id        text not null,
  -- The digest told about the events after the previous digest's last_event_id, up to this one.
  last_event_id    bigint not null,
  n_events         integer not null check (n_events > 0),
  sent_at          timestamptz not null default now(),
  -- The day in Dhaka the digest belongs to.
  sent_day         date not null,
  status           text not null check (status in ('sending', 'sent', 'failed', 'gone')),
  -- What the push service answered (201 when delivered to it), null when it could not be reached.
  http_status      integer
);
-- At most one digest per followed item per day, whatever the worker does: a second claim for the
-- same day fails here (the worker also keeps 24 hours between two).
create unique index push_log_one_a_day on app.push_log (identity_id, kind, target_id, sent_day) where status in ('sending', 'sent');
create index push_log_target on app.push_log (identity_id, kind, target_id, sent_at desc);
create index push_log_sent_at on app.push_log (sent_at);
comment on table app.push_log is 'Every alert digest sent or tried (worker/jobs/alerts.ts).';

-- Small facts the worker keeps between runs (the last refresh it acted on, …).
create table app.job_state (
  job         text primary key,
  value       text,
  updated_at  timestamptz not null default now()
);
comment on table app.job_state is 'Worker bookkeeping: one value per job (worker/index.ts).';
