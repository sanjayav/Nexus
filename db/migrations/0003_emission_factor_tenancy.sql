-- 0003_emission_factor_tenancy — global vs tenant emission factors.
--
-- emission_factors had no owner, and any tenant admin (admin.org — which every
-- self-registered workspace owner holds) could overwrite or deactivate the
-- factors every tenant calculates with. Now:
--   org_id IS NULL      → global library, writable only with platform.emission_factors
--   org_id = <tenant>   → that tenant's custom factors, visible/writable only to it

ALTER TABLE emission_factors
  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organisations(id) ON DELETE CASCADE;

-- The old natural-key constraint spans tenants; replace it with one unique
-- index for the global library and one per tenant.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'emission_factors'::regclass AND contype = 'u'
  LOOP
    EXECUTE format('ALTER TABLE emission_factors DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_emission_factors_global
  ON emission_factors (scope, category, fuel_or_activity, region, source, source_version, valid_from)
  WHERE org_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_emission_factors_org
  ON emission_factors (org_id, scope, category, fuel_or_activity, region, source, source_version, valid_from)
  WHERE org_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_emission_factors_org ON emission_factors(org_id) WHERE org_id IS NOT NULL;
