-- 0004_assignment_workflow — who did what, for the server-side state machine
-- (shared/workflow/assignmentFsm.ts) and four-eyes checks.
--
-- prepared_by   last user to change a data field (value, narrative, evidence…)
-- submitted_by  user who moved the item to 'submitted'
-- reviewed_by / approved_by + timestamps
-- last_transition {from,to,by,at} — enables the 10-minute "undo my decision"

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS prepared_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS last_transition JSONB;
