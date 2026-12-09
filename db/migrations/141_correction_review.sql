-- Moderators review correction requests (app.correction_request, 140) in /admin/corrections. Each
-- decision is one more step in the console's append-only log, like approving a photo: the request
-- id, the status given and the record id go in `detail`, a moderator's note in `reason`.
-- Added at integration (9 Dec 2026): the corrections form and the console were built in parallel.

alter table app.moderation_log drop constraint moderation_log_action_check;
alter table app.moderation_log add constraint moderation_log_action_check
  check (action in ('sign_in', 'sign_in_failed', 'sign_out', 'approve', 'reject', 'remove',
                    'remove_photo', 'block', 'unblock', 'correction'));
