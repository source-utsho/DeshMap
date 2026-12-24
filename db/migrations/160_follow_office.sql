-- Network step 1 (docs/specs/network-1-pages-feed/PLAN.md §2 e, §3): an office can be followed.
-- Never edit this file once applied; add a new one.
--
-- Only app.follow widens. watch_target, follow_event and push_log keep their three kinds: push for
-- offices is out of this step (SPEC §6), and the alerts worker skips office follows.

alter table app.follow
  drop constraint follow_kind_check,
  add constraint follow_kind_check check (kind in ('place', 'work', 'firm', 'office'));
