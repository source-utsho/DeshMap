-- Answers to an open report (card 3b, docs/SPEC.md §8): anyone may say "this is work X" about an
-- approved open report (migration 144), by choosing a work. A sixth kind of app.contribution,
-- moderated like every other: pending, seen only by its author and moderators until approved.
-- Approved, the report's page says "a citizen says this is <work>" and that work's page lists the
-- report's photos as from citizens. Nothing official changes, and several approved answers may
-- name different works: each is shown, none is taken as the truth. Range 142-149: contributions
-- additions (docs/ARCHITECTURE.md).
--
--   record_id       the work the answer names (its record, as for every kind but an open report);
--   open_report_id  the open report it answers.

alter table app.contribution drop constraint contribution_kind_check;
alter table app.contribution add constraint contribution_kind_check check (kind in ('pin', 'photos', 'report', 'confirm', 'open', 'answer'));

alter table app.contribution
  -- An answer goes with its report; reports are never deleted today, but an answer must not
  -- outlive one (it would name a work for photos nobody can see).
  add column open_report_id bigint references app.contribution (contribution_id) on delete cascade,
  add constraint contribution_answer_report check ((kind = 'answer') = (open_report_id is not null));

-- One answer per device and report while it stands (the route refuses a second: 409), so a count
-- of answers naming a work is a count of different devices.
create unique index contribution_answer_once on app.contribution (open_report_id, identity_id)
  where kind = 'answer' and status in ('pending', 'approved');
-- The report page: its approved answers.
create index contribution_answers_of_report on app.contribution (open_report_id) where kind = 'answer' and status = 'approved';

comment on column app.contribution.open_report_id is 'answer: the open report (kind open) whose photos the answer says are of work record_id.';
