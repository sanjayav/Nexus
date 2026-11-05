-- 0401_cn_region — the mainland-China data-residency region (E4: M13).
--
-- `cn` = Alibaba Cloud, East China 2 (Shanghai). Routing lives in
-- shared/regions.ts + api/_db.ts: an org in `cn` is served from
-- DATABASE_URL_CN, and when that is unset every request for it fails closed
-- (RegionNotConfiguredError) — it never falls back to the control-plane DB.
-- Registration and provisioning refuse to create a `cn` org on a deployment
-- without DATABASE_URL_CN.

ALTER TABLE organisations DROP CONSTRAINT IF EXISTS organisations_region_check;
ALTER TABLE organisations ADD CONSTRAINT organisations_region_check
  CHECK (region IN ('us', 'eu', 'apac', 'cn'));
