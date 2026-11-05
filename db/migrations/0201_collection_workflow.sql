-- 0201_collection_workflow — one collection pipeline (E2: M5, M6, M8).
--
-- question_assignments is the single record a figure travels through:
--   contributor submits → named reviewer (or an in-scope reviewer) reviews →
--   named approver (or an in-scope approver) approves.
-- Every approval writes one immutable assignment_approvals row with a content
-- hash; reports cite that row (api/_approvedValues.ts). The parallel
-- data_value submit/review/approve/publish path is retired in the API.
--
--   question_assignments  + reviewer_user_id, approver_user_id   named RACI per item
--                         + owning_department                    归口部门 (functional owner)
--                         + row_version                          optimistic edit-conflict check
--   reporting_periods     + data_cutoff                          数据截止日 — default due date
--   evidence              + assignment_id, org_id                files hang off the assignment
--   ai_extractions        + assignment_id
--   assignment_approvals  append-only approval log (content-hashed)
--   assignment_reminders  催办 / reminders / escalations, one per kind × recipient × day
--   job_runs              one row per scheduled job × day (idempotency + observability)

-- ── Assignments: RACI, department, version ────────────────────────────────
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS reviewer_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS approver_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS owning_department TEXT;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_qa_reviewer ON question_assignments(reviewer_user_id) WHERE reviewer_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_qa_approver ON question_assignments(approver_user_id) WHERE approver_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_qa_org_period ON question_assignments(org_id, period_id);
CREATE INDEX IF NOT EXISTS idx_qa_due_open ON question_assignments(due_date) WHERE status <> 'approved';

-- Per-cell "Connector" entry was a simulation and is gone; live feeds land
-- through /api/connectors. Strip it from the allowed-modes list.
UPDATE question_assignments
   SET entry_modes = COALESCE(NULLIF((
         SELECT jsonb_agg(m) FROM jsonb_array_elements_text(entry_modes) AS m WHERE m <> 'Connector'
       ), 'null'::jsonb), '["Manual"]'::jsonb)
 WHERE entry_modes ? 'Connector';

-- ── Period data cut-off (数据截止日) ────────────────────────────────────────
ALTER TABLE reporting_periods ADD COLUMN IF NOT EXISTS data_cutoff DATE;

-- ── Evidence belongs to the assignment ────────────────────────────────────
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS assignment_id UUID REFERENCES question_assignments(id) ON DELETE CASCADE;
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organisations(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_evidence_assignment ON evidence(assignment_id) WHERE assignment_id IS NOT NULL;

-- Files already recorded on an assignment (evidence_ids) move to it.
UPDATE evidence e
   SET assignment_id = qa.id, org_id = qa.org_id
  FROM question_assignments qa
 WHERE e.assignment_id IS NULL
   AND qa.evidence_ids IS NOT NULL
   AND jsonb_typeof(qa.evidence_ids) = 'array'
   AND qa.evidence_ids ? e.id::text;

ALTER TABLE ai_extractions ADD COLUMN IF NOT EXISTS assignment_id UUID REFERENCES question_assignments(id) ON DELETE SET NULL;

-- ── Approval content hash ─────────────────────────────────────────────────
-- Length-prefixed fields (bytes) so no value can be confused with a
-- separator; NULL is '-;'. Mirrored by computeApprovalHash in
-- api/_approvedValues.ts (a test asserts both agree).
CREATE OR REPLACE FUNCTION nexus_hash_field(x text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN x IS NULL THEN '-;' ELSE octet_length(x)::text || ':' || x || ';' END
$$;

CREATE OR REPLACE FUNCTION nexus_approval_hash(
  p_assignment uuid, p_question uuid, p_entity uuid, p_period uuid,
  p_value numeric, p_unit text, p_narrative text, p_evidence jsonb
) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'sha256:' || encode(sha256(convert_to(
           'nexus.approval.v1'
           || nexus_hash_field(p_assignment::text)
           || nexus_hash_field(p_question::text)
           || nexus_hash_field(p_entity::text)
           || nexus_hash_field(p_period::text)
           || nexus_hash_field(trim_scale(p_value)::text)
           || nexus_hash_field(p_unit)
           || nexus_hash_field(p_narrative)
           || nexus_hash_field(COALESCE((
                SELECT string_agg(x, ',' ORDER BY x COLLATE "C")
                  FROM jsonb_array_elements_text(
                    CASE WHEN jsonb_typeof(p_evidence) = 'array' THEN p_evidence ELSE '[]'::jsonb END
                  ) AS x
              ), '')),
         'UTF8')), 'hex')
$$;

-- ── Approvals (append-only) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS assignment_approvals (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  assignment_id         UUID NOT NULL REFERENCES question_assignments(id) ON DELETE CASCADE,
  questionnaire_item_id UUID,
  framework_id          TEXT NOT NULL,
  gri_code              TEXT NOT NULL,
  line_item             TEXT NOT NULL,
  entity_id             UUID,
  period_id             UUID,
  response_type         TEXT,
  value                 NUMERIC,
  unit                  TEXT,
  narrative_body        TEXT,
  evidence_ids          JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash          TEXT NOT NULL,
  approved_by           UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  superseded_at         TIMESTAMPTZ,
  superseded_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  superseded_reason     TEXT,
  source                TEXT NOT NULL DEFAULT 'workflow' CHECK (source IN ('workflow', 'backfill'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_assignment_approvals_current
  ON assignment_approvals(assignment_id) WHERE superseded_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assignment_approvals_lookup
  ON assignment_approvals(org_id, period_id, entity_id, questionnaire_item_id) WHERE superseded_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_assignment_approvals_assignment ON assignment_approvals(assignment_id, approved_at DESC);

-- Content is immutable; the only allowed change is superseding a current row once.
CREATE OR REPLACE FUNCTION nexus_approvals_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.superseded_at IS NOT NULL
     OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.value IS DISTINCT FROM OLD.value
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW.narrative_body IS DISTINCT FROM OLD.narrative_body
     OR NEW.evidence_ids IS DISTINCT FROM OLD.evidence_ids
     OR NEW.assignment_id IS DISTINCT FROM OLD.assignment_id
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at THEN
    RAISE EXCEPTION 'assignment_approvals rows are immutable (only a current row can be superseded)';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS trg_assignment_approvals_guard ON assignment_approvals;
CREATE TRIGGER trg_assignment_approvals_guard BEFORE UPDATE ON assignment_approvals
  FOR EACH ROW EXECUTE FUNCTION nexus_approvals_guard();

-- Approved items that predate this table get one backfilled approval each.
INSERT INTO assignment_approvals
  (org_id, assignment_id, questionnaire_item_id, framework_id, gri_code, line_item, entity_id, period_id,
   response_type, value, unit, narrative_body, evidence_ids, content_hash, approved_by, approved_at, source)
SELECT qa.org_id, qa.id, qa.questionnaire_item_id, qa.framework_id, qa.gri_code, qa.line_item, qa.entity_id, qa.period_id,
       qa.response_type, qa.value, qa.unit, qa.narrative_body, COALESCE(qa.evidence_ids, '[]'::jsonb),
       nexus_approval_hash(qa.id, qa.questionnaire_item_id, qa.entity_id, qa.period_id,
                           qa.value, qa.unit, qa.narrative_body, qa.evidence_ids),
       qa.approved_by, COALESCE(qa.approved_at, qa.last_updated, now()), 'backfill'
  FROM question_assignments qa
 WHERE qa.status = 'approved' AND qa.org_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM assignment_approvals ap WHERE ap.assignment_id = qa.id AND ap.superseded_at IS NULL);

-- ── Reminders, 催办 and escalations ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS assignment_reminders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  assignment_id     UUID NOT NULL REFERENCES question_assignments(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN (
                      'due_soon_7', 'due_soon_1', 'overdue',
                      'review_pending', 'approval_pending',
                      'escalated_reviewer', 'escalated_owner', 'chase')),
  recipient_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  recipient_email   TEXT NOT NULL,
  sent_on           DATE NOT NULL,
  due_date          DATE,
  sent_by           UUID REFERENCES users(id) ON DELETE SET NULL,  -- NULL = the daily job
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, kind, recipient_email, sent_on)
);
CREATE INDEX IF NOT EXISTS idx_assignment_reminders_assignment ON assignment_reminders(assignment_id, created_at DESC);

CREATE TABLE IF NOT EXISTS job_runs (
  job         TEXT NOT NULL,
  run_on      DATE NOT NULL,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  stats       JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (job, run_on)
);
