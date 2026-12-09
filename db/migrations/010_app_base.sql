-- The base of the `app` schema: what people create lives here and is never rebuilt (CLAUDE.md
-- "Layout"). Numbers 010-099 are the shared base; each feature has its own range
-- (docs/ARCHITECTURE.md "Migrations"). Never edit this file once applied; add a new one.

create schema if not exists app;

-- A device that has done something needing an identity (contributing, following on the server).
-- Created lazily: reading DeshMap never creates one. The id is random; the browser holds it in a
-- signed httpOnly cookie (src/lib/identity). An account, when signed in, builds on top of it.
create table app.identity (
  identity_id   text primary key check (identity_id ~ '^[A-Za-z0-9_-]{22}$'),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  -- Set by a moderator (docs/SPEC.md §8 "ability to block an identity"); a blocked identity can
  -- read everything and change nothing.
  blocked_at    timestamptz,
  block_reason  text,
  check ((blocked_at is null) = (block_reason is null))
);
comment on table app.identity is 'Anonymous device identities (signed cookie dm_id); see src/lib/identity.';

-- Fixed-window counters for rate limits (src/lib/http/rate-limit.ts). key_hash is a keyed hash of
-- the IP /64 or identity: the address itself is never stored.
create table app.rate_limit (
  bucket        text not null,
  key_hash      text not null,
  window_start  timestamptz not null,
  window_sec    integer not null check (window_sec > 0),
  hits          integer not null default 1,
  primary key (bucket, key_hash, window_start)
);
create index rate_limit_window_start on app.rate_limit (window_start);
comment on table app.rate_limit is 'Rate-limit counters per bucket, hashed key and window; pruned by pruneRateLimits().';
