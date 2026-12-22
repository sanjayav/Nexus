-- 0006_chain_anchor_columns — schema drift found by the migration baseline.
--
-- GET /api/blockchain?view=anchors selects anchor_method, confirmed_at and
-- bitcoin_block_height, but no DDL ever created them, so the Audit chain page
-- returned 500 ("column anchor_method does not exist") on every database.

ALTER TABLE chain_anchors ADD COLUMN IF NOT EXISTS anchor_method TEXT NOT NULL DEFAULT 'opentimestamps';
ALTER TABLE chain_anchors ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
ALTER TABLE chain_anchors ADD COLUMN IF NOT EXISTS bitcoin_block_height INTEGER;
