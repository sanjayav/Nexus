-- 0504_upload_intents — track direct (signed-URL) uploads until they are confirmed.
--
-- POST /api/workflow evidence-upload-url records the object key it signed; a
-- successful or rejected confirm-evidence-upload removes the row. The daily
-- cron (/api/cron/escalate → server/platform/uploadSweep.ts) deletes the
-- storage objects of intents older than 24 hours (the browser never confirmed)
-- and then the rows, so abandoned uploads do not pile up in the bucket.
--
-- Additive and idempotent. RLS on (the API connects as the table owner; no
-- policies, so no other role reads it).

CREATE TABLE IF NOT EXISTS storage_upload_intents (
  object_path TEXT PRIMARY KEY,
  bucket TEXT NOT NULL CHECK (bucket IN ('evidence', 'report-artifacts')),
  org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_storage_upload_intents_created ON storage_upload_intents(created_at);
ALTER TABLE storage_upload_intents ENABLE ROW LEVEL SECURITY;
