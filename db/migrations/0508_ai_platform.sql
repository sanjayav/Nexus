-- 0508_ai_platform — AI as a metered, cited, auditable capability.
--
--   ai_usage             One row per AI request that reached a model: who, which
--                        feature, provider, model, tokens, outcome. The daily
--                        token budget of an organisation is the sum of its rows
--                        since 00:00 UTC (server/ai/usage.ts).
--   org_settings         + ai_daily_token_budget: per-organisation override of the
--                        deployment default (NULL = default).
--   ai_drafts            Drafts from POST /api/ai/draft: the text as runs, the
--                        approved values it cites and the numerals that matched
--                        no source. Insertion into a report is by draft id.
--   ai_draft_insertions  Where a draft was placed: the report-section blocks that
--                        hold AI-generated text, so the label stays with them.
--   ai_review_summaries  The reviewer briefing of one assignment version in one
--                        language (POST /api/ai/review-summary).
--   ai_gap_analyses      + question_hash: the cached answer belongs to its question.
--
-- Additive and idempotent. RLS on every new table (the API connects as the
-- table owner; no policies, so no other role reads them). No functions.

CREATE TABLE IF NOT EXISTS ai_usage (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  feature       TEXT NOT NULL,
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL,
  tokens_in     INTEGER NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
  tokens_out    INTEGER NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
  cached_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cached_tokens >= 0),
  calls         INTEGER NOT NULL DEFAULT 1 CHECK (calls >= 0),
  status        TEXT NOT NULL CHECK (status IN ('ok', 'error', 'refused', 'aborted')),
  request_id    TEXT,
  is_demo       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_org_created ON ai_usage(org_id, created_at DESC);
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;

ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS ai_daily_token_budget BIGINT
  CHECK (ai_daily_token_budget IS NULL OR ai_daily_token_budget > 0);

CREATE TABLE IF NOT EXISTS ai_drafts (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  user_id               UUID REFERENCES users(id) ON DELETE SET NULL,
  action                TEXT NOT NULL CHECK (action IN ('draft', 'rewrite', 'shorten', 'expand', 'formal', 'translate')),
  framework_id          TEXT,
  section               TEXT,
  questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE SET NULL,
  reporting_year        INTEGER,
  entity_id             UUID REFERENCES org_entities(id) ON DELETE SET NULL,
  body                  TEXT NOT NULL,
  segments              JSONB NOT NULL DEFAULT '[]'::jsonb,
  citations             JSONB NOT NULL DEFAULT '[]'::jsonb,
  unverified_numerals   JSONB NOT NULL DEFAULT '[]'::jsonb,
  model                 TEXT,
  provider              TEXT,
  locale                TEXT,
  tokens_in             INTEGER,
  tokens_out            INTEGER,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_drafts_org_created ON ai_drafts(org_id, created_at DESC);
ALTER TABLE ai_drafts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS ai_draft_insertions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  draft_id    UUID NOT NULL REFERENCES ai_drafts(id) ON DELETE CASCADE,
  section_id  UUID NOT NULL REFERENCES report_sections(id) ON DELETE CASCADE,
  block_ids   TEXT[] NOT NULL,
  inserted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_draft_insertions_section ON ai_draft_insertions(section_id, inserted_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_draft_insertions_draft ON ai_draft_insertions(draft_id);
ALTER TABLE ai_draft_insertions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS ai_review_summaries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES question_assignments(id) ON DELETE CASCADE,
  row_version   INTEGER NOT NULL,
  locale        TEXT NOT NULL,
  summary       JSONB NOT NULL,
  model         TEXT,
  provider      TEXT,
  tokens_in     INTEGER,
  tokens_out    INTEGER,
  created_by    UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, row_version, locale)
);
CREATE INDEX IF NOT EXISTS idx_ai_review_summaries_org ON ai_review_summaries(org_id);
ALTER TABLE ai_review_summaries ENABLE ROW LEVEL SECURITY;

ALTER TABLE ai_gap_analyses ADD COLUMN IF NOT EXISTS question_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_gap_analyses_question
  ON ai_gap_analyses(org_id, framework_id, reporting_year, question_hash, created_at DESC);
