-- Network step 2, sign-up by email, mobile number or Facebook (docs/specs/network-2-sign-up/PLAN.md
-- §3): the whole step's schema. Numbers 161-199 are the network's. Never edit this file once
-- applied; add a new one.
--
-- Additive only: the code on main does not know these columns and tables, and while the switch
-- DESHMAP_NET_SIGNUP is off no route reads them. Old rows: every account gets made_by 'passkey',
-- no area and "here now" off by the defaults; every follow gets auto = false.
--
-- No column holds an email address, a number, a Facebook identity or a position in clear
-- (SPEC B21, B32). Each is kept as a keyed mark (HMAC, 43 base64url characters) and a locked form
-- (AES-256-GCM under DESHMAP_CONTACT_KEY, which is not in the database: src/lib/auth/contact.ts).

alter table app.account
  -- How the account was made (B23 counts). Today's createAccount keeps working through the default.
  add column made_by text not null default 'passkey' check (made_by in ('passkey', 'email', 'mobile', 'facebook')),
  -- The area the member chose (B15, B16): a place id of pub.place, which is rebuilt nightly, so no
  -- foreign key.
  add column area_place_id text check (area_place_id is null or area_place_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  -- "Keep my area where I am" (B31): off until the member turns it on; the one current place and when.
  add column here_on boolean not null default false,
  add column here_place_id text check (here_place_id is null or here_place_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  add column here_set_at timestamptz;

-- The follow "here now" made, so that moving on deletes only that one, never a follow made by hand.
alter table app.follow add column auto boolean not null default false;

-- A way an account signs in by: an email address, a mobile number or a Facebook identity.
create table app.account_way (
  way_id        bigint generated always as identity primary key,
  account_id    text not null references app.account (account_id) on delete cascade,
  way           text not null check (way in ('email', 'mobile', 'facebook')),
  -- HMAC(mark key, way:detail): finds the account at sign-in; cannot be turned back into the detail.
  mark          text not null check (mark ~ '^[A-Za-z0-9_-]{43}$'),
  -- Key-version byte, nonce, ciphertext, tag. Read by nothing in this step (PLAN §2 a).
  locked        bytea not null check (octet_length(locked) between 30 and 320),
  -- What the account page shows: "r•••@gmail.com", "01•••••••89"; none for Facebook.
  masked        text check (char_length(masked) <= 80),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  unique (way, mark),
  check ((way = 'facebook') = (masked is null))
);
create index account_way_account on app.account_way (account_id);
comment on table app.account_way is 'Ways an account signs in by: marks and locked details only, never in clear (src/lib/auth/ways.ts).';

-- A member's latest position (B32, B34): one row per member, replaced, never added to; no track.
create table app.member_position (
  account_id  text primary key references app.account (account_id) on delete cascade,
  locked      bytea not null check (octet_length(locked) between 30 and 199),
  sent_at     timestamptz not null default now()
);
comment on table app.member_position is 'The latest position a member sent, locked; nobody is shown it.';

-- A code on its way (B9). Keyed by the mark: no address in it, locked or clear. The code is stored
-- as HMAC(mark key, mark:code), so a copy of the table cannot be searched for the million codes.
create table app.login_code (
  way         text not null check (way in ('email', 'mobile')),
  mark        text not null check (mark ~ '^[A-Za-z0-9_-]{43}$'),
  code_hash   text not null check (char_length(code_hash) between 32 and 128),
  tries       smallint not null default 0 check (tries >= 0),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  primary key (way, mark)
);
create index login_code_expires on app.login_code (expires_at);

-- A way that may not make or join an account again (B20): written when a blocked account is
-- deleted, and it outlives the account. The mark only: no locked detail. key_version says which
-- contact key made the mark (a refused mark cannot be re-made under a new key).
create table app.refused_mark (
  way          text not null check (way in ('email', 'mobile', 'facebook')),
  mark         text not null check (mark ~ '^[A-Za-z0-9_-]{43}$'),
  key_version  smallint not null check (key_version between 1 and 255),
  reason       text check (char_length(reason) <= 500),
  created_at   timestamptz not null default now(),
  primary key (way, mark)
);

-- Codes sent a day (Dhaka) per way and transport (B11's daily stop, B23's counts). Preview and test
-- sends ('screen', 'file') are counted apart from real ones.
create table app.send_count (
  day        date not null,
  way        text not null check (way in ('email', 'mobile')),
  transport  text not null check (transport ~ '^[a-z]{1,20}$'),
  sent       integer not null default 0 check (sent >= 0),
  primary key (day, way, transport)
);
