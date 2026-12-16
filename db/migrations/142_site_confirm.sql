-- Citizen confirmation of a work's site (docs/LOCATE.md "Method 8"): "Is this the site?" answered
-- yes / no / not sure about one pin or road line of a work, sent and moderated like every other
-- contribution (a new kind of app.contribution), and the yes a moderator gives by approving a photo
-- taken within 300 m of a pin. Range 142-149: contributions additions (docs/ARCHITECTURE.md).
--
-- What is sent is only the answer and which site it is about: never the phone's position (that
-- leaves the phone only as a pin contribution the person chose, "Pin it here").
--
-- The rule (src/lib/contrib/confirm.ts, and app.site_outcome below, kept equal by a test):
--   per work and site, each person's latest approved answer counts once (a person: a device and
--   every account it signed in with, app.site_person); a yes from an approved photo near the pin is
--   that person's yes unless they also answered; the author of a citizen pin does not count for it;
--   two or more "no" -> disputed (the pin is hidden; the work keeps only its other places, if any);
--   one "no"         -> review (moderators look again; the pin stays as it was);
--   two or more "yes" and no "no" -> confirmed;
--   otherwise        -> open.
-- Nothing here changes `pub`: the work page reads the outcome live (src/lib/contrib/confirm.ts),
-- and the nightly build reads it read-only (etl/build/hooks/site_confirm.sql), both only while the
-- gate citizen_confirm is open (app.loc_gate, migration 300).

alter table app.contribution drop constraint contribution_kind_check;
alter table app.contribution add constraint contribution_kind_check check (kind in ('pin', 'photos', 'report', 'confirm'));

alter table app.contribution
  -- confirm: which site of the work (src/lib/contrib/confirm.ts placeKey: a gazetteer feature id,
  -- 'stretch:<road>:<from>-<to>', 'road:<road>', 'citizen:<contribution id>' or
  -- 'typed:<lng e6>:<lat e6>' for a pin the record's own coordinates gave)
  add column place_key   text check (char_length(place_key) between 3 and 160),
  add column answer      text check (answer in ('yes', 'no', 'not_sure')),
  -- the build's input hash of the row answered about, when the row has one (agent rows; null otherwise)
  add column input_hash  text check (input_hash ~ '^[0-9a-f]{32}$'),
  -- pin: how sure the phone was of its own position when the person chose "Pin it here" (metres);
  -- null for a pin put down on the map by hand
  add column accuracy_m  real check (accuracy_m >= 0 and accuracy_m <= 1000),
  add constraint contribution_confirm_check check ((kind = 'confirm') = (place_key is not null and answer is not null)),
  add constraint contribution_confirm_only check (kind = 'confirm' or input_hash is null),
  add constraint contribution_accuracy_pin check (kind = 'pin' or accuracy_m is null);

create index contribution_confirm on app.contribution (record_id, place_key) where kind = 'confirm';
comment on column app.contribution.place_key is 'confirm: the site of the work answered about (src/lib/contrib/confirm.ts placeKey).';

-- A photo set approved by a moderator whose photo GPS (read from the file the person chose to send,
-- shown to moderators only and cleared at the decision) lay within 300 m of a pin of the work: one
-- row per pin it was near, written in the same transaction as the approval, before the GPS is
-- forgotten. Only the distance is kept, never the position.
create table app.site_photo_vote (
  contribution_id  bigint not null references app.contribution (contribution_id) on delete cascade,
  record_id        text not null,
  place_key        text not null check (char_length(place_key) between 3 and 160),
  distance_m       integer not null check (distance_m between 0 and 300),
  created_at       timestamptz not null default now(),
  primary key (contribution_id, place_key)
);
create index site_photo_vote_record on app.site_photo_vote (record_id, place_key);
comment on table app.site_photo_vote is 'An approved photo taken within 300 m of a pin counts as a yes (docs/LOCATE.md method 8).';

-- Who counts as one person (docs/LOCATE.md method 8, "each person once"): a device identity and
-- every account it has been signed in with, followed both ways and as far as the links go (a device
-- signed in as account A, A signed in on a second device, that device used without signing in ...).
-- Links come from the contributions themselves (identity + account) and from sign-in sessions
-- (app.session.identity_id). The label is the smallest node of the group, an account ('a:...')
-- before any device ('i:...'). Without this, answering once on a device without signing in and
-- once signed in on the same device counted as two people.
create function app.site_person(p_identity text, p_account text) returns text
  language sql stable parallel safe
as $$
  with recursive walk(k, id) as (
    select n.k, n.id from (values ('i', p_identity), ('a', p_account)) n(k, id) where n.id is not null
    union
    select nx.k, nx.id
      from walk w
      cross join lateral (
        select 'a'::text, c.account_id from app.contribution c where w.k = 'i' and c.identity_id = w.id and c.account_id is not null
        union all
        select 'a', s.account_id from app.session s where w.k = 'i' and s.identity_id = w.id
        union all
        select 'i', c.identity_id from app.contribution c where w.k = 'a' and c.account_id = w.id
        union all
        select 'i', s.identity_id from app.session s where w.k = 'a' and s.account_id = w.id and s.identity_id is not null
      ) nx(k, id)
  )
  select min(k || ':' || id) from walk
$$;
comment on function app.site_person(text, text) is 'One person for method 8: a device and every account it signed in with (followed transitively); the smallest label, an account first.';

-- Every counted answer: approved confirm contributions and the photo yeses of approved sets (a set
-- taken down stops counting). One row per contribution; the latest per person is chosen by readers.
-- The author of an approved citizen pin does not count for that pin ('citizen:<id>'): a pin needs
-- two people besides the one who put it there.
create view app.site_vote as
select v.record_id, v.place_key, v.person, v.answer, v.via, v.contribution_id, v.at
  from (
    select c.record_id, c.place_key, app.site_person(c.identity_id, c.account_id) as person, c.answer,
           'answer'::text as via, c.contribution_id, coalesce(c.moderated_at, c.created_at) as at
      from app.contribution c
     where c.kind = 'confirm' and c.status = 'approved'
    union all
    select pv.record_id, pv.place_key, app.site_person(c.identity_id, c.account_id), 'yes', 'photo', c.contribution_id,
           coalesce(c.moderated_at, c.created_at)
      from app.site_photo_vote pv join app.contribution c using (contribution_id)
     where c.status = 'approved'
  ) v
 where not exists (
   select 1 from app.contribution pin
    where pin.contribution_id = (case when v.place_key ~ '^citizen:[0-9]{1,18}$' then substr(v.place_key, 9)::bigint end)
      and app.site_person(pin.identity_id, pin.account_id) = v.person);
comment on view app.site_vote is 'Approved site answers and photo yeses (docs/LOCATE.md method 8); a person''s latest answer per work and site counts.';

-- The rule on counted answers (each person once).
create function app.site_outcome(n_yes integer, n_no integer) returns text
  language sql immutable parallel safe
  return case when n_no >= 2 then 'disputed' when n_no = 1 then 'review' when n_yes >= 2 then 'confirmed' else 'open' end;

-- The tally of one work's sites. `p_record_ids` are the work's member records (any of them may have
-- been the one answered about). A person's explicit answer wins over their photo; otherwise their
-- latest counts. 'not_sure' is counted apart and changes nothing.
create function app.site_tally(p_record_ids text[])
  returns table (place_key text, n_yes integer, n_no integer, n_not_sure integer, outcome text, last_at timestamptz)
  language sql stable parallel safe
as $$
  with latest as (
    select distinct on (v.place_key, v.person) v.place_key, v.answer, v.at
      from app.site_vote v
     where v.record_id = any(p_record_ids)
     order by v.place_key, v.person, (v.via = 'answer') desc, v.at desc, v.contribution_id desc
  )
  select l.place_key,
         count(*) filter (where l.answer = 'yes')::int,
         count(*) filter (where l.answer = 'no')::int,
         count(*) filter (where l.answer = 'not_sure')::int,
         app.site_outcome(count(*) filter (where l.answer = 'yes')::int, count(*) filter (where l.answer = 'no')::int),
         max(l.at)
    from latest l
   group by l.place_key
$$;
comment on function app.site_tally(text[]) is 'Counted answers and the outcome per site of one work (docs/LOCATE.md method 8).';

-- The moderation log names the new kind in its detail only; no new action.
