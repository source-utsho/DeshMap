-- The gold set (app.loc_gold, migration 303; card K2): a row can be set aside without deleting it.
-- Owner, 23 Dec 2026: LGED's school layer is a name aid only, its points never place anything. The
-- gold rows whose point came from that layer are re-based (`pnpm loc:gold rebase`): moved to the one
-- OpenStreetMap / NSDI point the gold set's own rules find for the work, or, when there is none,
-- marked unusable here with the reason. Unusable rows stay for the record and are left out of every
-- measurement (scripts/loc-eval.ts --gold) and of the walk sheet. Never edit this file once applied.

alter table app.loc_gold
  add column unusable text check (unusable is null or length(unusable) between 3 and 300);

comment on column app.loc_gold.unusable is
  'null: the row is used. Otherwise why it is set aside (for example its point came from the LGED school layer and no OSM/NSDI point replaces it); loc:eval --gold skips it.';
