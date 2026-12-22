-- 0507_supabase_advisors — clear the Supabase database advisor warnings.
--
--   function_search_path_mutable  The four integrity functions (approval hashing, the
--                                 approvals append-only trigger and the lifecycle guard)
--                                 get a fixed search_path, so a caller's search_path
--                                 can never redirect what they resolve. They use only
--                                 built-in functions (sha256, convert_to, encode,
--                                 trim_scale) and each other.
--   duplicate_index               0000_baseline created two identical indexes three
--                                 times over. The copy backing a constraint or with the
--                                 clearer name stays; the twin goes.
--
-- Idempotent; no data changes.

ALTER FUNCTION nexus_hash_field(text) SET search_path = pg_catalog, public;
ALTER FUNCTION nexus_approval_hash(uuid, uuid, uuid, uuid, numeric, text, text, jsonb)
  SET search_path = pg_catalog, public;
ALTER FUNCTION nexus_approvals_guard() SET search_path = pg_catalog, public;
ALTER FUNCTION nexus_guard(boolean, text) SET search_path = pg_catalog, public;

-- report_artifacts.verification_token: the UNIQUE constraint's own index stays.
DROP INDEX IF EXISTS idx_report_verification;
-- report_share_links(token): idx_report_share_links_token stays.
DROP INDEX IF EXISTS idx_share_links_token;
-- saved_views(user_id, page): idx_saved_views_user_page stays.
DROP INDEX IF EXISTS idx_saved_views_user;
