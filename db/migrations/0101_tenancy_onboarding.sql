-- 0101_tenancy_onboarding — platform-operator provisioning (M1), invitations
-- end to end (M4) and the one tenant setup checklist (M2).
--
--   organisations          kind (tenant | platform), lifecycle status, plan,
--                          licensed frameworks, China identifiers (统一社会信用代码,
--                          证券代码), consolidation method, provisioning stamps.
--   nexus platform org     the one 'platform' organisation that holds Nexus
--                          staff accounts. It has no tenant roles and no data;
--                          tenant queries filter on the token's org, so an
--                          operator session never reads tenant ESG data.
--   org_entities           included_from (纳入合并范围日期).
--   invitations            only a SHA-256 of the token is stored; name, entity
--                          scope, language, revoke / accept stamps, resend count.
--   org_setup_state        checklist confirmations + the kickoff record.
--   platform_audit_log     every operator action (append-only by convention).
--   support_access_grants  time-boxed, read-only support access that the
--                          tenant admin must approve.

-- ── organisations ────────────────────────────────────────────────────────
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'tenant';
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS seat_limit INTEGER;
-- NULL = every catalogue framework (existing tenants keep what they had).
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS licensed_frameworks TEXT[];
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS uscc TEXT;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS stock_code_a TEXT;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS stock_code_h TEXT;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS listing_venue TEXT;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS consolidation_method TEXT;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS provisioned_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS provisioned_at TIMESTAMPTZ;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS suspended_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE organisations ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_kind_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_kind_check CHECK (kind IN ('tenant', 'platform'));
ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_status_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_status_check CHECK (status IN ('active', 'suspended'));
ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_plan_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_plan_check CHECK (plan IN ('trial', 'standard', 'enterprise'));
ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_consolidation_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_consolidation_check
  CHECK (consolidation_method IS NULL OR consolidation_method IN ('operational_control', 'financial_control', 'equity_share'));
-- Format only; the GB 32100-2015 check digit is verified by shared/org/identifiers.ts.
ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_uscc_format;
ALTER TABLE organisations ADD CONSTRAINT organisations_uscc_format
  CHECK (uscc IS NULL OR uscc ~ '^[0-9A-HJ-NPQRTUWXY]{18}$');
CREATE UNIQUE INDEX IF NOT EXISTS uq_organisations_uscc ON organisations(uscc) WHERE uscc IS NOT NULL;

-- The Nexus platform organisation (staff accounts only). Fixed id so that
-- operator grants in every environment point at the same row.
INSERT INTO organisations (id, name, slug, kind, status, plan, country)
VALUES ('00000000-0000-0000-0000-0000000a0000', 'Nexus Platform', 'nexus-platform', 'platform', 'active', 'enterprise', 'GB')
ON CONFLICT (id) DO UPDATE SET kind = 'platform';

-- ── org_entities ─────────────────────────────────────────────────────────
ALTER TABLE org_entities ADD COLUMN IF NOT EXISTS included_from DATE;

-- ── invitations ──────────────────────────────────────────────────────────
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS token_hash TEXT;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS entity_id UUID REFERENCES org_entities(id) ON DELETE SET NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS locale TEXT;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'member';
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS send_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS revoked_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS accepted_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

-- Existing rows: hash the stored token, then stop storing raw tokens at all.
UPDATE invitations SET token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')
 WHERE token_hash IS NULL AND token IS NOT NULL;
ALTER TABLE invitations ALTER COLUMN token DROP NOT NULL;
UPDATE invitations SET token = NULL WHERE token IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_invitations_token_hash ON invitations(token_hash) WHERE token_hash IS NOT NULL;

ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_status_check;
ALTER TABLE invitations ADD CONSTRAINT invitations_status_check CHECK (status IN ('pending', 'accepted', 'expired', 'revoked'));
ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_kind_check;
ALTER TABLE invitations ADD CONSTRAINT invitations_kind_check CHECK (kind IN ('member', 'first_admin'));

-- One open invitation per address per organisation: older duplicates expire.
UPDATE invitations i SET status = 'expired'
 WHERE i.status = 'pending'
   AND EXISTS (
     SELECT 1 FROM invitations j
      WHERE j.org_id = i.org_id AND lower(j.email) = lower(i.email) AND j.status = 'pending'
        AND (j.created_at > i.created_at OR (j.created_at = i.created_at AND j.id > i.id))
   );
CREATE UNIQUE INDEX IF NOT EXISTS uq_invitations_pending_email
  ON invitations(org_id, lower(email)) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_invitations_org ON invitations(org_id, created_at DESC);

-- ── setup checklist state ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS org_setup_state (
  org_id UUID PRIMARY KEY REFERENCES organisations(id) ON DELETE CASCADE,
  roles_confirmed_at TIMESTAMPTZ,
  roles_confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  kickoff_at TIMESTAMPTZ,
  kickoff_by UUID REFERENCES users(id) ON DELETE SET NULL,
  kickoff_year INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tenants that already exist were set up before the checklist: mark them done
-- so their admins are not sent back through setup.
INSERT INTO org_setup_state (org_id, roles_confirmed_at, kickoff_at)
SELECT o.id, now(), now() FROM organisations o
 WHERE o.kind = 'tenant'
   AND EXISTS (SELECT 1 FROM question_assignments qa WHERE qa.org_id = o.id)
ON CONFLICT (org_id) DO NOTHING;

-- ── operator audit ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS platform_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  operator_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_org_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_audit_created ON platform_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_org ON platform_audit_log(target_org_id, created_at DESC);

-- ── support access (tenant-consented, time-boxed, read-only) ─────────────
CREATE TABLE IF NOT EXISTS support_access_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  operator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  operator_email TEXT NOT NULL,
  reason TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'revoked')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_support_access_org ON support_access_grants(org_id, requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_support_access_open
  ON support_access_grants(org_id, operator_user_id) WHERE status = 'pending';
