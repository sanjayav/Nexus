-- 0301_report_lifecycle — the report object, its sections, citations of
-- approved values, frozen versions, signatures and read receipts.
-- Rules live in shared/reports/lifecycle.ts; the API is api/reports/index.ts.
--
-- The baseline's `reports` table (framework_name, pages, …) was never read by
-- the API — only demo rows were written to it. It is kept, renamed, so no data
-- is lost on databases that have rows in it.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'reports' AND column_name = 'framework_name'
  ) THEN
    ALTER TABLE reports RENAME TO reports_legacy;
  END IF;
END $$;

-- Raises inside a batched transaction so the whole batch rolls back. The API
-- runs `SELECT nexus_guard(<condition>, '<code>')` as the first statement of a
-- write batch (Neon HTTP transactions are non-interactive).
CREATE OR REPLACE FUNCTION nexus_guard(ok boolean, code text) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN
    RAISE EXCEPTION 'nexus_guard:%', code USING ERRCODE = 'P0001';
  END IF;
  RETURN true;
END $$;

CREATE TABLE IF NOT EXISTS reports (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id               UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  period_id            UUID NOT NULL REFERENCES reporting_periods(id) ON DELETE RESTRICT,
  framework_id         TEXT NOT NULL,
  template             TEXT NOT NULL CHECK (template IN ('cn-sse', 'gri')),
  language             TEXT NOT NULL CHECK (language IN ('zh', 'en')),
  title                TEXT NOT NULL,
  state                TEXT NOT NULL DEFAULT 'drafting'
                         CHECK (state IN ('drafting', 'in_review', 'pending_signoff', 'locked', 'published')),
  owner_id             UUID NOT NULL REFERENCES users(id),
  signatory_ids        UUID[] NOT NULL DEFAULT '{}',
  annual_report_date   DATE,
  revision             INTEGER NOT NULL DEFAULT 1,
  created_by           UUID NOT NULL REFERENCES users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, period_id)
);
CREATE INDEX IF NOT EXISTS idx_reports_org ON reports(org_id, state);

CREATE TABLE IF NOT EXISTS report_sections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id        UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  org_id           UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  template_key     TEXT NOT NULL,
  position         INTEGER NOT NULL,
  number           TEXT NOT NULL,
  chapter          TEXT NOT NULL,
  title            TEXT NOT NULL,
  mandatory        BOOLEAN NOT NULL DEFAULT false,
  owner_id         UUID REFERENCES users(id),
  reviewer_id      UUID REFERENCES users(id),
  due_date         DATE,
  status           TEXT NOT NULL DEFAULT 'not_started'
                     CHECK (status IN ('not_started', 'drafting', 'in_review', 'returned', 'final')),
  body             JSONB NOT NULL DEFAULT '{"v":1,"blocks":[]}'::jsonb,
  revision         INTEGER NOT NULL DEFAULT 0,
  stale            BOOLEAN NOT NULL DEFAULT false,
  -- people who changed the content since the last finalisation (four-eyes, gate S7)
  editors          UUID[] NOT NULL DEFAULT '{}',
  submitted_by     UUID REFERENCES users(id),
  submitted_at     TIMESTAMPTZ,
  finalised_by     UUID REFERENCES users(id),
  finalised_at     TIMESTAMPTZ,
  return_note      TEXT,
  lock_user_id     UUID REFERENCES users(id),
  lock_expires_at  TIMESTAMPTZ,
  updated_by       UUID REFERENCES users(id),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (report_id, template_key)
);
CREATE INDEX IF NOT EXISTS idx_report_sections_report ON report_sections(report_id, position);
CREATE INDEX IF NOT EXISTS idx_report_sections_owner ON report_sections(org_id, owner_id);

-- One row per cited number. `fingerprint` is NULL until the citation is pinned
-- to an approved value; once pinned, value/unit/approval are frozen here and
-- compared with the live assignment on every read (stale detection).
CREATE TABLE IF NOT EXISTS report_citations (
  id              UUID PRIMARY KEY,
  report_id       UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  section_id      UUID NOT NULL REFERENCES report_sections(id) ON DELETE CASCADE,
  org_id          UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  assignment_id   UUID REFERENCES question_assignments(id) ON DELETE SET NULL,
  label           TEXT NOT NULL,
  framework_id    TEXT,
  code            TEXT,
  line_item       TEXT,
  value           NUMERIC,
  unit            TEXT,
  approved_at     TIMESTAMPTZ,
  approved_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  approval_id     TEXT,
  fingerprint     TEXT,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  pinned_by       UUID REFERENCES users(id),
  pinned_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_report_citations_section ON report_citations(section_id);
CREATE INDEX IF NOT EXISTS idx_report_citations_assignment ON report_citations(assignment_id);

-- Immutable frozen candidates. `snapshot` is the hashed content;
-- content_hash = sha256(canonicalJson(snapshot)) (shared/reports/canonical.ts).
CREATE TABLE IF NOT EXISTS report_versions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id            UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  org_id               UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  major                INTEGER NOT NULL,
  minor                INTEGER NOT NULL,
  rc                   INTEGER NOT NULL,
  state                TEXT NOT NULL DEFAULT 'candidate'
                         CHECK (state IN ('candidate', 'withdrawn', 'locked', 'published', 'superseded')),
  snapshot             JSONB NOT NULL,
  content_hash         TEXT NOT NULL,
  frozen_by            UUID NOT NULL REFERENCES users(id),
  frozen_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrawn_by         UUID REFERENCES users(id),
  withdrawn_at         TIMESTAMPTZ,
  withdraw_reason      TEXT,
  board_meeting_date   DATE,
  board_resolution_no  TEXT,
  board_session        TEXT,
  board_recorded_by    UUID REFERENCES users(id),
  board_recorded_at    TIMESTAMPTZ,
  locked_by            UUID REFERENCES users(id),
  locked_at            TIMESTAMPTZ,
  published_by         UUID REFERENCES users(id),
  published_at         TIMESTAMPTZ,
  UNIQUE (report_id, major, minor, rc)
);
CREATE INDEX IF NOT EXISTS idx_report_versions_report ON report_versions(report_id, frozen_at DESC);
-- At most one live candidate / locked version per report.
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_versions_open
  ON report_versions(report_id) WHERE state IN ('candidate', 'locked');

CREATE TABLE IF NOT EXISTS report_signatures (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id    UUID NOT NULL REFERENCES report_versions(id) ON DELETE CASCADE,
  report_id     UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  org_id        UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  signer_id     UUID NOT NULL REFERENCES users(id),
  content_hash  TEXT NOT NULL,
  comment       TEXT,
  signed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at     TIMESTAMPTZ,
  void_reason   TEXT,
  UNIQUE (version_id, signer_id)
);

CREATE TABLE IF NOT EXISTS report_read_receipts (
  report_id     UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_hash  TEXT NOT NULL,
  read_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (report_id, user_id, content_hash)
);

-- Published files point back at the version they were rendered from.
ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS report_id UUID REFERENCES reports(id) ON DELETE SET NULL;
ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS report_version_id UUID REFERENCES report_versions(id) ON DELETE SET NULL;
ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS content_sha256 TEXT;
CREATE INDEX IF NOT EXISTS idx_report_artifacts_version ON report_artifacts(report_version_id);
