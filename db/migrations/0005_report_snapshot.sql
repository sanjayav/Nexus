-- 0005_report_snapshot — publish freezes the report.
--
-- The public share link and the DOCX export used to re-query live
-- question_assignments, so edits after publishing changed what readers saw
-- under a "published" hash. publish-report now stores the exact report input
-- it rendered the PDF from; every later rendition reads this snapshot.

ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS snapshot JSONB;
ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS snapshot_sha256 TEXT;
