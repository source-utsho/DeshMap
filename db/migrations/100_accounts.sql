-- Accounts, passkeys and sessions (docs/SPEC.md §8 "Sign-in"): a display name and one or more
-- passkeys — no phone, no e-mail, no password. An account sits on top of the anonymous device
-- identity (app.identity, 010_app_base.sql); it never replaces it. Range 100-149 belongs to the
-- contributions feature (docs/ARCHITECTURE.md "app schema and migrations"). Code: src/lib/auth.

create table app.account (
  account_id        text primary key check (account_id ~ '^[A-Za-z0-9_-]{22}$'),
  display_name      text not null check (char_length(display_name) between 1 and 80),
  -- The user handle given to authenticators (WebAuthn user.id). Random and separate from the
  -- account id, so the passkey list on a phone says nothing that links to DeshMap's own ids.
  webauthn_user_id  text not null unique check (webauthn_user_id ~ '^[A-Za-z0-9_-]{16,86}$'),
  created_at        timestamptz not null default now(),
  -- Set by a moderator together with the identity that contributed (docs/SPEC.md §8).
  blocked_at        timestamptz,
  block_reason      text,
  check ((blocked_at is null) = (block_reason is null))
);
comment on table app.account is 'Passkey accounts: display name only (src/lib/auth).';

create table app.passkey (
  -- base64url, as the browser reports it.
  credential_id  text primary key check (char_length(credential_id) between 16 and 1400),
  account_id     text not null references app.account (account_id) on delete cascade,
  public_key     bytea not null,
  counter        bigint not null default 0 check (counter >= 0),
  transports     text[] not null default '{}',
  device_type    text not null check (device_type in ('singleDevice', 'multiDevice')),
  backed_up      boolean not null default false,
  aaguid         text,
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz
);
create index passkey_account on app.passkey (account_id);
comment on table app.passkey is 'WebAuthn credentials of an account (public keys only).';

-- A signed-in browser. The cookie holds a random token; only its hash is stored, so a copy of this
-- table signs nobody in.
create table app.session (
  token_hash    text primary key,
  account_id    text not null references app.account (account_id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index session_account on app.session (account_id);
create index session_expires on app.session (expires_at);

-- One WebAuthn ceremony in progress. Used once: the verify step deletes the row it reads, so a
-- challenge can never be answered twice. The browser holds the id in a short signed cookie.
create table app.auth_challenge (
  challenge_id      text primary key,
  purpose           text not null check (purpose in ('register', 'login', 'add_passkey')),
  challenge         text not null,
  account_id        text references app.account (account_id) on delete cascade,
  webauthn_user_id  text,
  display_name      text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null,
  check (purpose <> 'register' or (webauthn_user_id is not null and display_name is not null)),
  check (purpose <> 'add_passkey' or account_id is not null)
);
create index auth_challenge_expires on app.auth_challenge (expires_at);

-- The moderation console's sessions (DESHMAP_ADMIN_KEY sign-in; separate cookie). `label` is the
-- name the moderator gave for the audit log.
create table app.admin_session (
  token_hash    text primary key,
  label         text not null check (char_length(label) between 1 and 60),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index admin_session_expires on app.admin_session (expires_at);
