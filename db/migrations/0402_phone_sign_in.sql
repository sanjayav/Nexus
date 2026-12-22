-- 0402_phone_sign_in — mobile number + SMS code sign-in (E4: M13).
--
--   users.phone        E.164 (+8613800000000, +85251234567, +85361234567).
--                      Optional; unique when set. Phone is a second sign-in
--                      identifier, never a replacement for the email.
--   auth_phone_codes   one row per code sent. Only an HMAC of the code is
--                      stored. A code lives 5 minutes, allows 5 wrong tries,
--                      and is consumed on first success. A new send supersedes
--                      older open codes for the same number. Rows are written
--                      for unknown numbers too (user_id NULL, never
--                      verifiable) so responses and timing do not reveal
--                      whether a number has an account.

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_e164;
ALTER TABLE users ADD CONSTRAINT users_phone_e164 CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{6,14}$');
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone ON users(phone) WHERE phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS auth_phone_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        TEXT NOT NULL,
  user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  code_hash    TEXT NOT NULL,
  provider     TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  ip_address   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auth_phone_codes_phone ON auth_phone_codes(phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_phone_codes_open ON auth_phone_codes(phone) WHERE consumed_at IS NULL;
