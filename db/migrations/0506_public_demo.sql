-- 0506_public_demo — one shared, read-only public demo workspace.
--
--   organisations.is_public_demo   true for the ONE organisation anyone may explore
--                                  from the sign-in page ("Explore the demo
--                                  workspace", api/auth/demo.ts). Every session in
--                                  that organisation — the demo button, a password,
--                                  SSO, an API key — is read-only: mutations answer
--                                  403 `demo_read_only` (server/auth/principal.ts,
--                                  server/http/route.ts). Clients who want to use
--                                  Nexus start their own 90-day trial instead.
--   uq_organisations_public_demo   at most one organisation is the public demo.
--   organisations_public_demo_check
--                                  the public demo is a tenant and never carries a
--                                  trial end date, so trial expiry and the trial
--                                  reminder cron can never reach it.
--
-- The Nexus Demo Workspace (…0001) becomes the public demo where it exists (a no-op on a
-- database without it; the demo seed sets the flag itself, db/seeds/demo/nexus-demo-org.ts).
--
-- Additive and idempotent. No new tables, so the RLS gate (db/migrate.ts) is unaffected.

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS is_public_demo BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uq_organisations_public_demo
  ON organisations ((is_public_demo)) WHERE is_public_demo;

UPDATE organisations
   SET is_public_demo = true, trial_ends_at = NULL
 WHERE id = '00000000-0000-0000-0000-000000000001' AND kind = 'tenant';

ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_public_demo_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_public_demo_check
  CHECK (NOT is_public_demo OR (kind = 'tenant' AND trial_ends_at IS NULL));
