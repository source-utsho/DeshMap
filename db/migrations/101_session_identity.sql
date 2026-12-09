-- A signed-in session belongs to the device identity it was started on (docs/SPEC.md §8: an
-- account builds on the anonymous identity, it does not replace it). Signing out ends both; a
-- moderator's block of that identity can be traced to the account it was signed in as.

alter table app.session add column identity_id text references app.identity (identity_id) on delete cascade;
create index session_identity on app.session (identity_id) where identity_id is not null;
comment on column app.session.identity_id is 'The device identity (dm_id) this session was started on.';
