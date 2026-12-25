-- Network step 3, posts, part 1 (docs/specs/network-3-posts/PLAN.md §2 a, §3): posts with their
-- photos, comments and likes; what a member is told; the daily counts; the files to be destroyed.
-- Numbers 161-199 are the network's. Never edit this file once applied; add a new one.
--
-- Additive only: no table of today changes, and while the switch DESHMAP_NET_POSTS is off no route
-- reads or writes these. A post names its page by record id, place id, office id or firm id, with no
-- foreign key: `pub` is rebuilt and swapped every night.
--
-- Ids of posts, photos and comments are random, 22 characters of base64url (src/lib/identity/token.ts
-- newIdentityId): they stand in addresses, and one must not be worked out from another (SPEC C28, C74).
--
-- WHAT EVERYBODY MAY SEE of these rows is one rule, in src/lib/posts/visible.ts. Every query that
-- reads a post, a comment or a photo carries it (src/lib/posts/visible.test.ts).

create table app.post (
  post_id          text primary key check (post_id ~ '^[A-Za-z0-9_-]{22}$'),
  -- Its author. Null: the member has left and wanted the post to stay up ("A citizen", C64).
  account_id       text references app.account (account_id) on delete set null,
  -- Made by the post sheet when it opens and sent again with every try (C6), so that a try whose
  -- answer was lost finds the first post instead of making a second one. Null: sent without one.
  client_key       text check (client_key ~ '^[A-Za-z0-9_-]{22}$'),

  -- The one page it is for.
  page_kind        text not null check (page_kind in ('work', 'place', 'office', 'firm')),
  page_id          text not null,
  -- Kept from the day it was posted, for when that page is no longer in the data (C30): the page's
  -- title. And for a work its stage, so the post can say what it was that day (C22): a StageKey of
  -- src/lib/i18n/glossary.ts, and whether the plan was old with no tender seen.
  title_bn         text not null check (char_length(title_bn) between 1 and 300),
  title_en         text not null check (char_length(title_en) between 1 and 300),
  stage_then       text check (stage_then in ('planned', 'tender_open', 'tender_closed', 'under_way', 'completed', 'overdue',
                                              'completion_unpublished', 'cancelled')),
  plan_stale_then  boolean not null default false,

  -- Up to 500 letters, counted in code as people see them (2,000 code points at most). Empty only
  -- when there is a photo, which code checks: photos are other rows.
  body             text not null default '' check (char_length(body) <= 2000),

  -- public: everybody. waiting: made under a hold (its author and the moderator). hidden: by two
  -- members' reports (author and moderator). removed: by a moderator (the moderator only). A deleted
  -- post is no state, its row is gone; and "hidden by the clock" is a time, clock_due_at.
  state            text not null default 'public' check (state in ('public', 'waiting', 'hidden', 'removed')),
  removed_at       timestamptz,
  removed_rule     text check (char_length(removed_rule) between 1 and 40),
  removed_note     text check (char_length(removed_note) <= 500),
  -- Goes up by one when a moderator has looked and kept the post: the reports count from zero again (C35).
  report_round     integer not null default 0 check (report_round >= 0),
  -- The end of the 24 hours of the oldest open request for removal: from that second the post is not
  -- shown (C41). Compared when the post is read, so no job has to run for it.
  clock_due_at     timestamptz,

  -- Comments are not counted here: the clock can hide one with no write, so a kept count would lie.
  -- They are counted when read, through commentShownWhere.
  like_count       integer not null default 0 check (like_count >= 0),
  photo_count      integer not null default 0 check (photo_count between 0 and 4),
  -- To the millisecond, as JavaScript keeps a time: a list's cursor then names this row exactly.
  created_at       timestamptz(3) not null default now(),

  -- A record id of any source (its prefix is letters only: later sources add their own), a place id
  -- (src/lib/ids isPlaceId), or the number of an office or a firm.
  constraint post_page_id check (
    case page_kind
      when 'work' then page_id ~ '^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$'
      when 'place' then page_id ~ '^(BD|(DIV|D|U|UN|CC|PS)-[A-Za-z0-9_-]{1,60})$'
      else page_id ~ '^[1-9][0-9]{0,15}$'
    end),
  constraint post_stage_of_a_work check (page_kind = 'work' or (stage_then is null and not plan_stale_then)),
  constraint post_removed check (
    case when state = 'removed' then removed_at is not null and removed_rule is not null
         else removed_at is null and removed_rule is null and removed_note is null end)
);
-- A list that starts from the posts, newest first (the feed), and one page's own (C18).
create index post_newest on app.post (state, created_at desc, post_id desc);
create index post_page on app.post (page_kind, page_id, created_at desc, post_id desc);
create index post_account on app.post (account_id, created_at desc) where account_id is not null;
create unique index post_client_key on app.post (account_id, client_key);
comment on table app.post is
  'What members post on a page (src/lib/posts). Public at once; read only through visible.ts. client_key: one key for all tries of one post, unique for its member, so a retry finds the first post (C6).';

-- A post's photo. Uploaded first and unattached (post_id null), then named by the post. The files
-- are those of app.media: two sizes of WebP with nothing else in them, under a random name that says
-- nothing (src/lib/contrib/storage.ts).
create table app.post_photo (
  -- The id in /api/posts/photo/<id>.
  photo_id         text primary key check (photo_id ~ '^[A-Za-z0-9_-]{22}$'),
  -- Who uploaded it. Set to null, not deleted with the account: a photo of a post that stays up
  -- outlives its member. Unattached uploads are deleted by the account's deletion itself.
  account_id       text references app.account (account_id) on delete set null,
  post_id          text references app.post (post_id) on delete cascade,
  seq              smallint check (seq between 1 and 4),
  tag              text check (tag in ('before', 'during', 'after')),
  stored_name      text not null unique check (stored_name ~ '^[A-Za-z0-9_-]{2}/[A-Za-z0-9_-]{32}$'),
  -- The clear photo, while a blur somebody asked for waits for the moderator (C48): stored_name is
  -- the blurred one then, and this one is served to the moderator alone.
  clear_name       text unique check (clear_name ~ '^[A-Za-z0-9_-]{2}/[A-Za-z0-9_-]{32}$'),
  width            integer not null check (width > 0),
  height           integer not null check (height > 0),
  bytes            integer not null check (bytes > 0),
  thumb_width      integer not null check (thumb_width > 0),
  thumb_height     integer not null check (thumb_height > 0),
  thumb_bytes      integer not null check (thumb_bytes > 0),
  -- When the phone took it, and where, as everybody reads it (C12, C13): a union or pourashava, or
  -- the upazila or city corporation alone (rough); and whether that was at the work's drawn site.
  taken_at         timestamptz,
  place_id         text check (place_id ~ '^(U|UN|CC|PS)-[A-Za-z0-9_-]{1,60}$'),
  rough            boolean not null default false,
  at_site          boolean not null default false,
  -- The phone's exact position, locked (src/lib/auth/contact.ts, kind `photo`): opened by the
  -- moderator's console and nothing else (C14). Null: destroyed, its member left the post up.
  spot             bytea check (octet_length(spot) between 30 and 199),
  created_at       timestamptz not null default now(),

  unique (post_id, seq),
  constraint post_photo_in_a_post check ((post_id is null) = (seq is null)),
  constraint post_photo_taken check (post_id is null or taken_at is not null),
  constraint post_photo_two_files check (clear_name <> stored_name)
);
create index post_photo_account on app.post_photo (account_id) where account_id is not null;
create index post_photo_unattached on app.post_photo (created_at) where post_id is null;
comment on table app.post_photo is
  'Photos of posts, and uploads not yet in one. A file name that leaves this table goes into app.photo_trash by itself.';

create table app.post_comment (
  comment_id       text primary key check (comment_id ~ '^[A-Za-z0-9_-]{22}$'),
  post_id          text not null references app.post (post_id) on delete cascade,
  account_id       text references app.account (account_id) on delete set null,
  -- As app.post.client_key: one key for all tries of one comment.
  client_key       text check (client_key ~ '^[A-Za-z0-9_-]{22}$'),
  -- 1 to 300 letters, counted in code (1,200 code points at most).
  body             text not null check (char_length(body) between 1 and 1200),
  -- The states, the round and the clock are a post's. A comment is shown only while its post is.
  state            text not null default 'public' check (state in ('public', 'waiting', 'hidden', 'removed')),
  removed_at       timestamptz,
  removed_rule     text check (char_length(removed_rule) between 1 and 40),
  report_round     integer not null default 0 check (report_round >= 0),
  clock_due_at     timestamptz,
  created_at       timestamptz(3) not null default now(),

  constraint post_comment_removed check (
    case when state = 'removed' then removed_at is not null and removed_rule is not null
         else removed_at is null and removed_rule is null end)
);
create index post_comment_post on app.post_comment (post_id, created_at, comment_id);
create index post_comment_account on app.post_comment (account_id, created_at desc) where account_id is not null;
create unique index post_comment_client_key on app.post_comment (account_id, client_key);
comment on table app.post_comment is
  'Comments on posts (src/lib/posts). Read only through visible.ts. client_key: one key for all tries of one comment, unique for its member, so a retry finds the first (C6).';

-- One heart of one member on one post (C32). Nobody is shown who liked: no query lists accounts.
create table app.post_like (
  post_id          text not null references app.post (post_id) on delete cascade,
  account_id       text not null references app.account (account_id) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (post_id, account_id)
);
create index post_like_account on app.post_like (account_id);
comment on table app.post_like is 'Likes: app.post.like_count is raised and lowered with the row, in one transaction.';

-- What a member is told on "My page" about their post, their comment or their report (C27, C62).
create table app.member_notice (
  notice_id        bigint generated always as identity primary key,
  account_id       text not null references app.account (account_id) on delete cascade,
  kind             text not null check (kind in ('hidden', 'removed', 'blurred', 'removal_asked', 'put_back', 'report_decided',
                                                 'let_through', 'refused')),
  -- What it is about; for a comment, its post too. No foreign key: a notice outlives the row.
  post_id          text check (post_id ~ '^[A-Za-z0-9_-]{22}$'),
  comment_id       text check (comment_id ~ '^[A-Za-z0-9_-]{22}$'),
  -- The rule named, and the moderator's words. Never who asked or who reported.
  rule             text check (char_length(rule) between 1 and 40),
  note             text check (char_length(note) <= 500),
  created_at       timestamptz not null default now(),
  -- Null: not yet seen; "My page" carries a mark while there is one.
  seen_at          timestamptz,
  constraint member_notice_about check (post_id is not null or comment_id is not null)
);
create index member_notice_account on app.member_notice (account_id, created_at desc, notice_id desc);
comment on table app.member_notice is 'What a member is told on "My page"; seen_at null is "something new".';

-- How many of each act there were on a day in Dhaka, for the foot of the rules page (C53). A table,
-- because a deleted post leaves no row to count. It holds no id. Written by src/lib/posts/tally.ts.
create table app.post_tally (
  day              date not null,
  what             text not null check (what in ('made', 'hidden', 'put_back', 'removed', 'asks', 'asks_in_day', 'blurs')),
  n                integer not null default 0 check (n >= 0),
  primary key (day, what)
);
comment on table app.post_tally is 'Daily counts of what happened to posts (Dhaka days); no ids.';

-- Photo files that no row names any more: the worker destroys both sizes and then the line here
-- (docs/specs/network-3-posts/PLAN.md §3). The photo itself cannot be reached from the moment its
-- row is gone.
create table app.photo_trash (
  stored_name      text primary key check (stored_name ~ '^[A-Za-z0-9_-]{2}/[A-Za-z0-9_-]{32}$'),
  since            timestamptz not null default now()
);
comment on table app.photo_trash is
  'Photo files to destroy once `since` has come. Filled by the trigger on app.post_photo; code writes one kind of line, a new file''s name before the file, due in an hour.';

-- Files follow rows. A name that leaves app.post_photo goes into the trash in the same transaction,
-- whatever took it away: the photo's row deleted (alone, with its post, with a member's choice, after
-- the 30 days), or a blur that puts another file in its place. So no code path has to remember it.
-- And the trash never holds a name that a row has, this row or another: an asked blur moves the clear
-- file from stored_name to clear_name, and putting it back moves it again. Two updates for that stand
-- in ONE TRANSACTION: between two transactions the worker could destroy the clear file.
create function app.post_photo_to_trash() returns trigger language plpgsql as $$
begin
  -- `old` is null for a new row, `new` for a deleted one; a null name is no file.
  insert into app.photo_trash (stored_name)
  select gone.name
    from unnest(array[old.stored_name, old.clear_name]) as gone (name)
   where gone.name is not null
     and not exists (select 1 from app.post_photo f where f.stored_name = gone.name or f.clear_name = gone.name)
  on conflict (stored_name) do nothing;
  delete from app.photo_trash where stored_name in (new.stored_name, new.clear_name);
  return null;
end $$;
create trigger post_photo_to_trash after insert or delete or update of stored_name, clear_name on app.post_photo
  for each row execute function app.post_photo_to_trash();
