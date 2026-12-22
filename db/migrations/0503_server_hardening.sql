-- 0503_server_hardening — session revocation and server restructure support.
--
--   users.token_version                     bumped by "sign out everywhere", password
--                                           reset and password change. Every session
--                                           token carries the value it was issued with
--                                           (`tv`); server/auth/principal.ts refuses a
--                                           token whose `tv` differs, so one UPDATE
--                                           revokes every outstanding session of a user.
--   assurance_requests.statement_storage_path
--                                           object key of the signed assurance statement
--                                           PDF in the private `report-artifacts` bucket
--                                           (server/platform/storage.ts). New statements
--                                           go to storage when it is configured; the
--                                           BYTEA column keeps older rows and the
--                                           database storage mode. A statement lives in
--                                           exactly one place.
--
-- Additive and idempotent. No new tables, so the RLS gate (db/migrate.ts) is unaffected.

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE assurance_requests ADD COLUMN IF NOT EXISTS statement_storage_path TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_assurance_requests_statement_storage_path
  ON assurance_requests(statement_storage_path) WHERE statement_storage_path IS NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assurance_requests_statement_one_place') THEN
    ALTER TABLE assurance_requests ADD CONSTRAINT assurance_requests_statement_one_place
      CHECK (statement_storage_path IS NULL OR statement_pdf IS NULL) NOT VALID;
  END IF;
END $$;
