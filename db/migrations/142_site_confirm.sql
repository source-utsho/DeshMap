-- Citizen confirmation of a work's site (docs/LOCATE.md "Method 8"): "Is this the site?" answered
-- yes / no / not sure about one pin or road line of a work, sent and moderated like every other
-- contribution (a new kind of app.contribution), and the yes a moderator gives by approving a photo
-- taken within 300 m of a pin. Range 142-149: contributions additions (docs/ARCHITECTURE.md).
--
-- What is sent is only the answer and which site it is about: never the phone's position (that
-- leaves the phone only as a pin contribution the person chose, "Pin it here").
--
-- The rule (src/lib/contrib/confirm.ts, and app.site_outcome below, kept equal by a test):
--   per work and site, each person's latest approved answer counts once (a person: their account,
--   else their device identity); a yes from an approved photo near the pin is that person's yes
--   unless they also answered;
--   two or more "no" -> disputed (the pin is hidden, the work falls back to its area);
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

-- Every counted answer: approved confirm contributions and the photo yeses of approved sets (a set
-- taken down stops counting). One row per contribution; the latest per person is chosen by readers.
create view app.site_vote as
select c.record_id, c.place_key, coalesce('a:' || c.account_id, 'i:' || c.identity_id) as person, c.answer,
       'answer'::text as via, c.contribution_id, coalesce(c.moderated_at, c.created_at) as at
  from app.contribution c
 where c.kind = 'confirm' and c.status = 'approved'
union all
select v.record_id, v.place_key, coalesce('a:' || c.account_id, 'i:' || c.identity_id), 'yes', 'photo', c.contribution_id,
       coalesce(c.moderated_at, c.created_at)
  from app.site_photo_vote v join app.contribution c using (contribution_id)
 where c.status = 'approved';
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
