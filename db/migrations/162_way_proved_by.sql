-- Network step 2, card 16 (docs/specs/network-2-sign-up/cards/16-whole-step-review.md, finding M1):
-- how a way was proved. Never edit this file once applied; add a new one.
--
-- A way proved by a code shown on the screen (the preview sender) or written to a file (tests) was
-- never proved by the person who holds the address. The row must say so, so that the first real
-- proof of that address (a code truly sent to it) can take the way away from whoever claimed it.

alter table app.account_way
  add column proved_by text check (proved_by is null or proved_by ~ '^[a-z]{1,16}$');
comment on column app.account_way.proved_by is
  'What proved the way: the sender that carried the code (screen, file, postmark, alphasms) or facebook. Null: made before this column.';
