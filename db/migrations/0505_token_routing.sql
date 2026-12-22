-- 0505_token_routing — route public tokens to their region; one-time SSO exchange codes.
--
--   public_token_index    control plane (primary database). One row per public token
--                         (report verification QR codes, report share links, assurance
--                         upload links), keyed by the SHA-256 of the token, never the
--                         token itself. A public request hashes its token, finds the
--                         organisation here and reads the token's row from that
--                         organisation's region database only (server/platform/publicTokens.ts).
--                         The region is taken from organisations.region at lookup time,
--                         so a region relabel (scripts/relabel-region.ts) moves every
--                         token with its organisation. Written when a token is issued.
--   sso_exchange_codes    control plane. The WorkOS callback stores the SHA-256 of a
--                         one-time code (60 s, single use) and of a browser-binding
--                         cookie; the SPA swaps the code for a session with
--                         POST /api/auth/sso/exchange. A session token is never put in a URL.
--
-- Backfill: tokens that already exist in THIS database are indexed below (on the primary
-- that is every organisation stored there). Tokens held in other region databases are
-- indexed by `npm run db:backfill-public-tokens` (scripts/backfill-public-tokens.ts), and
-- until then a lookup that misses the index falls back to scanning the configured regions
-- and repairs the index on a hit.
--
-- Additive and idempotent. RLS on both tables (the API connects as the table owner; no
-- policies, so no other role reads them).

CREATE TABLE IF NOT EXISTS public_token_index (
  kind TEXT NOT NULL CHECK (kind IN ('report_verify', 'report_share', 'assurance_upload')),
  token_sha256 TEXT NOT NULL CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
  org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, token_sha256)
);
CREATE INDEX IF NOT EXISTS idx_public_token_index_org ON public_token_index(org_id);
ALTER TABLE public_token_index ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS sso_exchange_codes (
  code_sha256 TEXT PRIMARY KEY CHECK (code_sha256 ~ '^[0-9a-f]{64}$'),
  binding_sha256 TEXT NOT NULL CHECK (binding_sha256 ~ '^[0-9a-f]{64}$'),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sso_exchange_codes_expires ON sso_exchange_codes(expires_at);
ALTER TABLE sso_exchange_codes ENABLE ROW LEVEL SECURITY;

-- Backfill the tokens this database holds (only for organisations it knows).
INSERT INTO public_token_index (kind, token_sha256, org_id)
SELECT 'report_verify', encode(sha256(convert_to(ra.verification_token, 'UTF8')), 'hex'), ra.org_id
  FROM report_artifacts ra
 WHERE ra.verification_token IS NOT NULL AND ra.org_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM organisations o WHERE o.id = ra.org_id)
ON CONFLICT DO NOTHING;

INSERT INTO public_token_index (kind, token_sha256, org_id)
SELECT 'report_share', encode(sha256(convert_to(sl.token, 'UTF8')), 'hex'), sl.org_id
  FROM report_share_links sl
 WHERE sl.token IS NOT NULL AND sl.org_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM organisations o WHERE o.id = sl.org_id)
ON CONFLICT DO NOTHING;

INSERT INTO public_token_index (kind, token_sha256, org_id)
SELECT 'assurance_upload', encode(sha256(convert_to(ar.upload_token, 'UTF8')), 'hex'), ar.org_id
  FROM assurance_requests ar
 WHERE ar.upload_token IS NOT NULL AND ar.org_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM organisations o WHERE o.id = ar.org_id)
ON CONFLICT DO NOTHING;
