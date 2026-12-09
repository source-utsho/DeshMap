-- AI text: plain Bangla titles and explanations of works (docs/SPEC.md §13, docs/AI.md).
-- Range 200-249 belongs to the AI-text feature (docs/ARCHITECTURE.md "Migrations").
-- Never edit this file once applied; add a new one.
--
-- Every row refers to a work by a record id (stable across rebuilds), never by a `pub` key, and
-- there is no foreign key into `pub` (the nightly swap refuses to run then).

-- One machine-written text per record and fact sheet. `source_hash` is the hash of the fact sheet
-- the text was written from (src/lib/ai/facts.ts): when a published fact changes (the tender
-- closes, a contract is signed, a date moves) the hash changes and the old text is no longer shown.
create table app.ai_text (
  record_id      text not null check (record_id ~ '^[TCPLG]-[A-Za-z0-9-]{1,40}$'),
  source_hash    text not null check (source_hash ~ '^[0-9a-f]{32}$'),
  title_bn       text not null check (char_length(title_bn) between 4 and 160),
  -- Not in the first SPEC list: the English version needs a plain title too (docs/AI.md).
  title_en       text not null check (char_length(title_en) between 4 and 160),
  -- Three lines, joined with a newline: what and where · who pays and how much · who does it, by when.
  summary_bn     text not null check (char_length(summary_bn) between 20 and 1200),
  summary_en     text not null check (char_length(summary_en) between 20 and 1200),
  model          text not null check (char_length(model) between 1 and 80),
  origin         text not null check (origin in ('session', 'api')),
  prompt_version text not null,
  created_at     timestamptz not null default now(),
  primary key (record_id, source_hash)
);
comment on table app.ai_text is 'Machine-written plain titles and three-line explanations per record and fact-sheet hash (src/lib/ai, docs/AI.md).';

-- Every call to the Anthropic API, priced when it is made (src/lib/ai/cost.ts). The worker stops
-- when the sum of cost_usd (plus what open batches may still cost) would pass DESHMAP_AI_CAP_USD.
create table app.ai_spend (
  spend_id           bigint generated always as identity primary key,
  at                 timestamptz not null default now(),
  model              text not null,
  record_id          text,
  source_hash        text,
  batch_id           text,
  input_tokens       integer not null check (input_tokens >= 0),
  output_tokens      integer not null check (output_tokens >= 0),
  cache_read_tokens  integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  cost_usd           numeric(12, 6) not null check (cost_usd >= 0),
  -- accepted · rejected (the validators said no; reasons in detail) · refusal · error · max_tokens
  outcome            text not null check (outcome in ('accepted', 'rejected', 'refusal', 'error', 'max_tokens', 'stale')),
  detail             text
);
create index ai_spend_record on app.ai_spend (record_id, source_hash);
comment on table app.ai_spend is 'One row per Anthropic API request: tokens, cost in USD, outcome. Summed for the all-time cap.';

-- A work page was opened and had no text: the worker explains these after the open tenders.
-- Recorded from the visitor's browser (src/components/ai/AiRequestBeacon.tsx), at most once per
-- page view, rate limited per IP.
create table app.ai_request (
  record_id  text primary key check (record_id ~ '^[TCPLG]-[A-Za-z0-9-]{1,40}$'),
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  views      integer not null default 1 check (views > 0)
);
create index ai_request_first on app.ai_request (first_at);
comment on table app.ai_request is 'Works visitors opened while they had no AI text; the queue after open tenders.';

-- A Message Batch the worker sent and has not collected yet. Its worst-case cost counts against the
-- cap until its results are in. `items` keeps each request's record id, hash and fact sheet, so the
-- answers are checked against the facts they were written from.
create table app.ai_batch (
  batch_id     text primary key,
  created_at   timestamptz not null default now(),
  model        text not null,
  n_requests   integer not null check (n_requests > 0),
  est_max_usd  numeric(12, 6) not null check (est_max_usd >= 0),
  items        jsonb not null,
  ended_at     timestamptz,
  status       text not null default 'in_progress' check (status in ('in_progress', 'ended', 'failed'))
);
comment on table app.ai_batch is 'Message Batches sent by the AI worker; open ones reserve their worst-case cost against the cap.';
