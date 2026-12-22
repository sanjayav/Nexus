-- 0501_supabase_platform
--
-- Supabase is the platform's Postgres and file storage. The API connects
-- server-side as the table owner (role `postgres` on Supabase; your own role
-- locally and in CI), and authentication stays inside the app. Supabase also
-- publishes schema public through its Data API (PostgREST) to the roles anon,
-- authenticated and service_role. Nexus never uses that API, so nothing in
-- public may be reachable through it:
--
--   1. Row-level security is ON for every table in public, with no policies.
--      The owner bypasses RLS, so the app is unaffected; any other role sees
--      no rows. db/migrate.ts fails every later migration that leaves a public
--      table without RLS, so new tables must enable it in the same file.
--   2. anon, authenticated and service_role lose every privilege on tables,
--      sequences and functions in public, and default privileges stop future
--      objects from being granted to them. On a plain Postgres (local, CI)
--      those roles do not exist and this step is skipped.
--   3. EXECUTE on the app's own functions is revoked from PUBLIC (which every
--      role inherits); new functions this role creates start without it.
--
-- Storage: evidence files and published report PDFs move to Supabase Storage
-- (api/_storage.ts). Rows written before the move, and every row on a
-- deployment without Supabase Storage, keep their bytes in the row.
--   evidence.storage_path             object key in the private `evidence` bucket
--   report_artifacts.pdf_storage_path object key in the private `report-artifacts` bucket

-- ── Storage columns ─────────────────────────────────────────────────────────
ALTER TABLE evidence ADD COLUMN IF NOT EXISTS storage_path TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_evidence_storage_path ON evidence(storage_path) WHERE storage_path IS NOT NULL;

ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS pdf_storage_path TEXT;
ALTER TABLE report_artifacts ALTER COLUMN pdf_content DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_artifacts_pdf_storage_path ON report_artifacts(pdf_storage_path) WHERE pdf_storage_path IS NOT NULL;

-- A file's bytes live in at most one place. NOT VALID: checked for every new or
-- changed row, without re-validating rows written before this migration. (No
-- "must be somewhere" check: artefacts from before the report lifecycle
-- legitimately carry no PDF, and they are still updated.)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'evidence_storage_one_place' AND conrelid = 'evidence'::regclass) THEN
    ALTER TABLE evidence ADD CONSTRAINT evidence_storage_one_place
      CHECK (storage_path IS NULL OR file_bytes IS NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'report_artifacts_pdf_one_place' AND conrelid = 'report_artifacts'::regclass) THEN
    ALTER TABLE report_artifacts ADD CONSTRAINT report_artifacts_pdf_one_place
      CHECK (pdf_storage_path IS NULL OR pdf_content IS NULL) NOT VALID;
  END IF;
END $$;

-- ── 1. Row-level security on every table in public ─────────────────────────
-- Extension-owned tables are skipped: they belong to the extension, not the app.
DO $$
DECLARE
  t regclass;
BEGIN
  FOR t IN
    SELECT c.oid::regclass
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relrowsecurity
       AND NOT EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- ── 2. No Data API roles on anything in public ─────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- ── 3. The app's functions are not callable by PUBLIC ──────────────────────
-- Only functions this role owns, never an extension's (those belong to their owner).
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
       AND NOT EXISTS (SELECT 1 FROM pg_depend d
                        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
END $$;

-- Global (not per-schema): PostgreSQL cannot revoke a global default per schema.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
