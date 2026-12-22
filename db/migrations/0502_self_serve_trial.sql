-- 0502_self_serve_trial — self-serve organisations on a 90-day trial, requests
-- for the full platform, and the daily trial reminders.
--
--   organisations.signup_source   'operator' (provisioned in /console, the default
--                                 for every existing row) | 'self_serve' (/signup).
--   organisations.trial_*         start and end of the trial. Only a 'trial' plan
--                                 carries an end date; converting clears it. A
--                                 'trial' org with no end date (operator-provisioned)
--                                 never becomes read-only.
--   signup_verifications          one row per sign-up attempt. Only an HMAC of the
--                                 6-digit code is stored; the pending account (name,
--                                 company, bcrypt hash, consent) waits in `payload`
--                                 until the code is verified. 15-minute lifetime,
--                                 5 wrong tries burn it, first success consumes it.
--   upgrade_requests              "Request full platform" from a tenant; at most one
--                                 open ('open' | 'contacted') request per org. No
--                                 price or tier is chosen by the client: the
--                                 operator sets the internal plan when converting.
--   trial_notices                 which reminder (d14 / d7 / d1 / expired) an org has
--                                 already been sent — the cron's idempotency key.
--
-- Additive and idempotent. RLS is enabled on the new tables (the app connects as
-- the table owner, which bypasses RLS); Supabase's anon / authenticated roles get
-- nothing. The role checks are skipped on a plain local Postgres.

-- ── organisations ────────────────────────────────────────────────────────
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS signup_source TEXT NOT NULL DEFAULT 'operator';
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_signup_source_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_signup_source_check
  CHECK (signup_source IN ('operator', 'self_serve'));
ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_trial_dates_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_trial_dates_check
  CHECK (trial_ends_at IS NULL OR plan = 'trial');

CREATE INDEX IF NOT EXISTS idx_organisations_trial_ends
  ON organisations(trial_ends_at) WHERE plan = 'trial' AND trial_ends_at IS NOT NULL;

-- ── sign-up verification ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS signup_verifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL CHECK (email = lower(email)),
  code_hash     TEXT NOT NULL,
  payload       JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempts      INTEGER NOT NULL DEFAULT 0,
  send_count    INTEGER NOT NULL DEFAULT 1,
  last_sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip            TEXT,
  expires_at    TIMESTAMPTZ NOT NULL,
  consumed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_signup_verifications_email ON signup_verifications(email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_signup_verifications_open ON signup_verifications(email) WHERE consumed_at IS NULL;

-- ── requests for the full platform ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS upgrade_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  requested_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  -- The client's own estimate of how many people will use Nexus; optional.
  seats          INTEGER CHECK (seats IS NULL OR seats BETWEEN 1 AND 100000),
  message        TEXT,
  contact_phone  TEXT,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contacted', 'converted', 'declined')),
  handled_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  handled_at     TIMESTAMPTZ,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_upgrade_requests_open
  ON upgrade_requests(org_id) WHERE status IN ('open', 'contacted');
CREATE INDEX IF NOT EXISTS idx_upgrade_requests_status ON upgrade_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_upgrade_requests_org ON upgrade_requests(org_id, created_at DESC);

-- ── trial reminders already sent ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trial_notices (
  org_id   UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  kind     TEXT NOT NULL CHECK (kind IN ('d14', 'd7', 'd1', 'expired')),
  sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, kind)
);

-- ── row-level security (Supabase) ────────────────────────────────────────
ALTER TABLE signup_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE upgrade_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE trial_notices ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE signup_verifications, upgrade_requests, trial_notices FROM %I', r);
    END IF;
  END LOOP;
END $$;
