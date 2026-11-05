-- 0001_handler_ddl — DDL that used to run inside request handlers.
--
-- api/materiality/index.ts ran these on every cold start (ensureSchema) and
-- api/users/index.ts created user_preferences on every preferences call. Both
-- handlers are now DDL-free; the schema lives here. Also carries the
-- assurance_requests.requested_at backfill that api/setup.ts ran on each deploy.

ALTER TABLE material_topics ADD COLUMN IF NOT EXISTS likelihood INTEGER;
ALTER TABLE material_topics ADD COLUMN IF NOT EXISTS severity INTEGER;
ALTER TABLE material_topics ADD COLUMN IF NOT EXISTS time_horizon TEXT;
ALTER TABLE material_topics ADD COLUMN IF NOT EXISTS is_material BOOLEAN DEFAULT false;
ALTER TABLE material_topics ADD COLUMN IF NOT EXISTS threshold NUMERIC DEFAULT 3.0;

CREATE TABLE IF NOT EXISTS material_topic_iro (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID REFERENCES material_topics(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('impact','risk','opportunity')),
  description TEXT NOT NULL,
  severity INTEGER,
  likelihood INTEGER,
  time_horizon TEXT,
  scope TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS material_topic_stakeholder (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID REFERENCES material_topics(id) ON DELETE CASCADE,
  stakeholder_group TEXT NOT NULL,
  concern_rating INTEGER CHECK (concern_rating BETWEEN 1 AND 5),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_material_topic_iro_topic ON material_topic_iro(topic_id);
CREATE INDEX IF NOT EXISTS idx_material_topic_stakeholder_topic ON material_topic_stakeholder(topic_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_on_assignment BOOLEAN DEFAULT true,
  email_on_review_request BOOLEAN DEFAULT true,
  email_on_anomaly BOOLEAN DEFAULT true,
  digest_frequency TEXT DEFAULT 'daily' CHECK (digest_frequency IN ('none','daily','weekly')),
  updated_at TIMESTAMPTZ DEFAULT now()
);

UPDATE assurance_requests
   SET requested_at = COALESCE((to_jsonb(assurance_requests)->>'created_at')::timestamptz, now())
 WHERE requested_at IS NULL;
