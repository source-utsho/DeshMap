-- What a photo shows, as the person tapped it right after the shutter (docs/DESIGN.md "Capture and
-- Find it": road, bridge or culvert, drain, building, something else). Stored with the photo set so
-- moderators see it beside the photos; never shown publicly. A later check (the local model) may
-- compare it with the photo. Range 142-149: contributions additions (docs/ARCHITECTURE.md).
--
-- Null when the person did not tap (it is optional) and for every photo set sent before this, or
-- from the contribute page, which does not ask. The values are src/lib/contrib/photo-shows.ts
-- PHOTO_SHOWS, kept equal by a test.

alter table app.contribution
  add column photo_shows text check (photo_shows in ('road', 'bridge_culvert', 'drain', 'building', 'other')),
  add constraint contribution_photo_shows_photos check (kind = 'photos' or photo_shows is null);

comment on column app.contribution.photo_shows is 'photos: what the person tapped the photo shows (src/lib/contrib/photo-shows.ts); moderators only.';
