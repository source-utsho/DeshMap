-- Open reports (card 3a, docs/SPEC.md §8, docs/DESIGN.md "Capture and Find it"): a photo set that
-- matches no work, sent from the capture flow after "None of these". A fifth kind of
-- app.contribution, moderated like every other: pending, seen only by its author and moderators
-- until approved; approved, it is listed on its road and on the page of its union or pourashava.
-- It never belongs to a work (record_id is null) and never changes any official record. Range
-- 142-149: contributions additions (docs/ARCHITECTURE.md).
--
-- Where it is, as the phone worked it out (the position itself stays on the phone):
--   place_id   the union, pourashava or city corporation the phone was in (always);
--   road_code  the LGED road it was on (pub.road), when it was on one.
-- What it shows is photo_shows (migration 143), here shown to everyone as the sender's own choice.
-- The exact position is sent only when the person turned "Also send my exact position" on: lng,
-- lat and accuracy_m, seen by moderators only and cleared at their decision (store.ts moderate,
-- forgetDecidedGps), like a photo's stored place.

alter table app.contribution drop constraint contribution_kind_check;
alter table app.contribution add constraint contribution_kind_check check (kind in ('pin', 'photos', 'report', 'confirm', 'open'));

alter table app.contribution alter column record_id drop not null;

-- 110 wrote "a position only on a pin" as an unnamed check; it is found by what it says.
do $$
declare
  c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'app.contribution'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%(kind = ''pin''::text) OR ((lng IS NULL) AND (lat IS NULL) AND (zoom IS NULL))%';
  if c is null then
    raise exception 'the check "only a pin has a position" was not found';
  end if;
  execute format('alter table app.contribution drop constraint %I', c);
end
$$;

alter table app.contribution drop constraint contribution_accuracy_pin;
alter table app.contribution drop constraint contribution_photo_shows_photos;

alter table app.contribution
  add column place_id  text check (place_id ~ '^(UN|PS|CC)-[A-Za-z0-9_-]{1,60}$'),
  add column road_code text check (road_code ~ '^[A-Za-z0-9_-]{1,40}$'),
  -- every kind but an open report is about a work; an open report is about none
  add constraint contribution_record_or_open check ((kind = 'open') = (record_id is null)),
  add constraint contribution_open_where check (kind <> 'open' or place_id is not null),
  add constraint contribution_open_only check (kind = 'open' or (place_id is null and road_code is null)),
  -- a position: a pin's, or the one a person chose to attach to an open report (no zoom)
  add constraint contribution_position check (
    kind = 'pin'
    or (kind = 'open' and zoom is null and (lng is null) = (lat is null)
        and (lng is null or (lng between 88.0 and 92.7 and lat between 20.55 and 26.65)))
    or (lng is null and lat is null and zoom is null)),
  add constraint contribution_accuracy_position check (kind in ('pin', 'open') or accuracy_m is null),
  add constraint contribution_accuracy_open check (kind <> 'open' or accuracy_m is null or lng is not null),
  add constraint contribution_photo_shows_photos check (kind in ('photos', 'open') or photo_shows is null);

create index contribution_open_place on app.contribution (place_id, moderated_at desc) where kind = 'open' and status = 'approved';
create index contribution_open_road on app.contribution (road_code, moderated_at desc) where kind = 'open' and status = 'approved' and road_code is not null;

comment on column app.contribution.place_id is 'open: the union, pourashava or city corporation the phone was in (pub.place id).';
comment on column app.contribution.road_code is 'open: the LGED road the phone was on (pub.road), when on one.';
comment on column app.contribution.photo_shows is 'photos: what the person tapped the photo shows, moderators only; open: the same, shown publicly as their own choice (src/lib/contrib/photo-shows.ts).';
