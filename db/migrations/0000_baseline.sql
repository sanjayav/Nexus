-- 0000_baseline — the Nexus schema as of 2026-11-05.
--
-- Generated from the DDL that `npm run db:reset:local` executed before
-- migrations existed (api/setup.ts + the ensure*Schema helpers + DDL inside the
-- framework seeds and scripts/migrate-*.ts / seed-data-standard.ts), captured in
-- order with a ddl_command_end event trigger and de-duplicated (first
-- occurrence kept). Applying this file to an empty schema yields a
-- `pg_dump --schema-only` identical to that build.
--
-- Every statement is IF NOT EXISTS / additive, so this file is also safe to run
-- against a database that predates the migration runner (production built by
-- POST /api/setup): existing objects are skipped, missing ones are added.
-- Known drift it cannot reconcile: CHECK constraints / NOT NULLs on
-- assurance_requests and report_artifacts that differ depending on whether
-- api/setup.ts or scripts/migrate-report-artifacts.ts created the table first.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS organisations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
      industry TEXT, country TEXT, logo_url TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS region TEXT DEFAULT 'us' CHECK (region IN ('us','eu','apac'));

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS lei TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS legal_form TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS isin TEXT;

CREATE TABLE IF NOT EXISTS permissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      resource TEXT NOT NULL, action TEXT NOT NULL, description TEXT,
      UNIQUE(resource, action)
    );

CREATE TABLE IF NOT EXISTS roles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      name TEXT NOT NULL, slug TEXT NOT NULL, description TEXT,
      is_system BOOLEAN DEFAULT false, created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, slug)
    );

CREATE TABLE IF NOT EXISTS role_permissions (
      role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
      permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );

CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      password_hash TEXT NOT NULL, avatar_url TEXT,
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now(), last_login TIMESTAMPTZ
    );

CREATE TABLE IF NOT EXISTS user_roles (
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
      assigned_at TIMESTAMPTZ DEFAULT now(),
      assigned_by UUID REFERENCES users(id),
      PRIMARY KEY (user_id, role_id)
    );

CREATE TABLE IF NOT EXISTS invitations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      role_id UUID REFERENCES roles(id),
      invited_by UUID REFERENCES users(id),
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','accepted','expired')),
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS password_resets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, used_at);

CREATE TABLE IF NOT EXISTS user_mfa (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret_enc TEXT NOT NULL,
      enabled BOOLEAN DEFAULT false,
      recovery_codes_enc TEXT,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS facilities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT,
      location TEXT,
      country TEXT DEFAULT 'TH',
      type TEXT,
      latitude NUMERIC,
      longitude NUMERIC,
      production_volume NUMERIC DEFAULT 0,
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS emission_sources (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      facility_id UUID REFERENCES facilities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      scope INTEGER NOT NULL CHECK (scope IN (1,2,3)),
      category TEXT,
      fuel_type TEXT,
      unit TEXT DEFAULT 'tCO2e',
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS activity_data (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      facility_id UUID REFERENCES facilities(id),
      source_id UUID REFERENCES emission_sources(id),
      period_year INTEGER NOT NULL,
      period_month INTEGER CHECK (period_month BETWEEN 1 AND 12),
      scope INTEGER NOT NULL,
      category TEXT,
      subcategory TEXT,
      fuel_type TEXT,
      activity_value NUMERIC NOT NULL DEFAULT 0,
      activity_unit TEXT,
      emission_factor NUMERIC,
      ef_source TEXT,
      ef_unit TEXT,
      co2e_tonnes NUMERIC NOT NULL DEFAULT 0,
      co2 NUMERIC DEFAULT 0,
      ch4 NUMERIC DEFAULT 0,
      n2o NUMERIC DEFAULT 0,
      status TEXT DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','anchored')),
      submitted_by UUID REFERENCES users(id),
      approved_by UUID REFERENCES users(id),
      submitted_at TIMESTAMPTZ,
      approved_at TIMESTAMPTZ,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE activity_data ADD COLUMN IF NOT EXISTS source_calculator_id TEXT;

ALTER TABLE activity_data ADD COLUMN IF NOT EXISTS source_method_id TEXT;

ALTER TABLE activity_data ADD COLUMN IF NOT EXISTS formula TEXT;

CREATE TABLE IF NOT EXISTS workflow_tasks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','in_review','approved','rejected','anchored')),
      facility_id UUID REFERENCES facilities(id),
      data_type TEXT,
      period TEXT,
      priority TEXT DEFAULT 'medium' CHECK (priority IN ('low','medium','high','critical')),
      assigned_to UUID REFERENCES users(id),
      assigned_by UUID REFERENCES users(id),
      submitted_by UUID REFERENCES users(id),
      due_date DATE,
      completed_at TIMESTAMPTZ,
      comments JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS blockchain_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      reference_id UUID,
      data_hash TEXT NOT NULL,
      previous_hash TEXT,
      block_number INTEGER NOT NULL,
      transaction_hash TEXT NOT NULL,
      verifier_did TEXT,
      facility_name TEXT,
      event_type TEXT,
      status TEXT DEFAULT 'submitted' CHECK (status IN ('submitted','confirmed','anchored')),
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT,
      framework_name TEXT,
      title TEXT NOT NULL,
      period TEXT,
      status TEXT DEFAULT 'draft' CHECK (status IN ('draft','in_review','published','archived')),
      format TEXT DEFAULT 'PDF',
      pages INTEGER DEFAULT 0,
      assurance_status TEXT DEFAULT 'not_started',
      generated_by UUID REFERENCES users(id),
      published_at TIMESTAMPTZ,
      file_url TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS disclosure_responses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_code TEXT NOT NULL,
      disclosure_code TEXT NOT NULL,
      period_year INTEGER NOT NULL,
      response_data JSONB DEFAULT '{}'::jsonb,
      status TEXT DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','complete','approved')),
      updated_by UUID REFERENCES users(id),
      updated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, framework_code, disclosure_code, period_year)
    );

CREATE TABLE IF NOT EXISTS anomalies (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      facility_id UUID REFERENCES facilities(id),
      type TEXT NOT NULL,
      severity TEXT DEFAULT 'warning' CHECK (severity IN ('info','warning','critical')),
      title TEXT NOT NULL,
      description TEXT,
      scope INTEGER,
      metric TEXT,
      expected_value NUMERIC,
      actual_value NUMERIC,
      deviation_pct NUMERIC,
      status TEXT DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','dismissed')),
      detected_at TIMESTAMPTZ DEFAULT now(),
      resolved_at TIMESTAMPTZ,
      resolved_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS ai_narrative TEXT;

ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS ai_narrative_generated_at TIMESTAMPTZ;

ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS ai_narrative_model TEXT;

ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS ai_narrative_tokens_in INTEGER;

ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS ai_narrative_tokens_out INTEGER;

CREATE TABLE IF NOT EXISTS audit_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id),
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id UUID,
      details JSONB DEFAULT '{}'::jsonb,
      ip_address TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS questionnaire_item (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      section TEXT NOT NULL,
      subsection TEXT NOT NULL,
      gri_code TEXT NOT NULL,
      line_item TEXT NOT NULL,
      unit TEXT,
      scope_split TEXT,
      has_target BOOLEAN DEFAULT false,
      requires_coverage BOOLEAN DEFAULT false,
      default_workflow_role TEXT CHECK (default_workflow_role IN ('AUTO','FM','SO','TL')),
      entry_mode_default TEXT CHECK (entry_mode_default IN ('Manual','Calculator','Connector')),
      target_fy2026 NUMERIC,
      footnote_refs JSONB DEFAULT '[]'::jsonb,
      reporting_scope TEXT DEFAULT 'group' CHECK (reporting_scope IN ('group','jv')),
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(gri_code, line_item, scope_split, reporting_scope)
    );

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS line_item_zh TEXT;

CREATE TABLE IF NOT EXISTS reporting_year (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      organisation_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      status TEXT DEFAULT 'setup' CHECK (status IN ('setup','active','published')),
      published_at TIMESTAMPTZ,
      publish_hash TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(organisation_id, year)
    );

CREATE TABLE IF NOT EXISTS data_value (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
      reporting_year_id UUID REFERENCES reporting_year(id) ON DELETE CASCADE,
      facility_id UUID REFERENCES facilities(id),
      scope_key TEXT,
      value NUMERIC,
      unit TEXT,
      entry_mode TEXT CHECK (entry_mode IN ('Manual','Calculator','Connector')),
      status TEXT DEFAULT 'not_started' CHECK (status IN ('not_started','draft','submitted','reviewed','approved','rejected','published')),
      entered_by UUID REFERENCES users(id),
      entered_at TIMESTAMPTZ,
      submitted_at TIMESTAMPTZ,
      reviewed_by UUID REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      approved_by UUID REFERENCES users(id),
      approved_at TIMESTAMPTZ,
      value_hash TEXT,
      comment TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_data_value_year_item
      ON data_value(reporting_year_id, questionnaire_item_id);

CREATE TABLE IF NOT EXISTS historical_value (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      scope_key TEXT,
      value NUMERIC,
      source_report TEXT,
      confidence_score NUMERIC DEFAULT 1.0,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(questionnaire_item_id, year, scope_key)
    );

CREATE INDEX IF NOT EXISTS idx_historical_year
      ON historical_value(questionnaire_item_id, year);

CREATE TABLE IF NOT EXISTS evidence (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      data_value_id UUID REFERENCES data_value(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      file_type TEXT,
      file_size INTEGER,
      file_bytes BYTEA,
      uploaded_by UUID REFERENCES users(id),
      uploaded_at TIMESTAMPTZ DEFAULT now(),
      file_hash TEXT,
      storage_uri TEXT
    );

ALTER TABLE evidence ADD COLUMN IF NOT EXISTS file_bytes BYTEA;

CREATE INDEX IF NOT EXISTS idx_evidence_data_value ON evidence(data_value_id);

CREATE TABLE IF NOT EXISTS ai_extractions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      evidence_id UUID REFERENCES evidence(id) ON DELETE CASCADE,
      data_value_id UUID REFERENCES data_value(id) ON DELETE SET NULL,
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE SET NULL,
      extracted_value NUMERIC,
      extracted_unit TEXT,
      extracted_period TEXT,
      extracted_supplier TEXT,
      raw_response JSONB NOT NULL,
      confidence NUMERIC,
      tokens_in INTEGER,
      tokens_out INTEGER,
      cached_tokens INTEGER,
      model TEXT NOT NULL,
      accepted BOOLEAN,
      accepted_by UUID REFERENCES users(id),
      accepted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_ai_extractions_evidence ON ai_extractions(evidence_id);

CREATE INDEX IF NOT EXISTS idx_ai_extractions_data_value ON ai_extractions(data_value_id);

CREATE TABLE IF NOT EXISTS connector_receipt (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      data_value_id UUID REFERENCES data_value(id) ON DELETE CASCADE,
      connector_name TEXT NOT NULL,
      source_record_id TEXT,
      fetched_at TIMESTAMPTZ DEFAULT now(),
      payload_json JSONB DEFAULT '{}'::jsonb,
      receipt_hash TEXT
    );

CREATE TABLE IF NOT EXISTS audit_event (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      data_value_id UUID REFERENCES data_value(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL CHECK (event_type IN ('entered','submitted','reviewed','approved','rejected','published','assigned','overridden')),
      actor_user_id UUID REFERENCES users(id),
      actor_platform_role TEXT,
      actor_workflow_role TEXT,
      timestamp TIMESTAMPTZ DEFAULT now(),
      previous_hash TEXT,
      new_hash TEXT,
      comment TEXT
    );

CREATE INDEX IF NOT EXISTS idx_audit_event_value
      ON audit_event(data_value_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS calculator_input (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      data_value_id UUID REFERENCES data_value(id) ON DELETE CASCADE,
      input_key TEXT NOT NULL,
      value NUMERIC,
      unit TEXT,
      source TEXT CHECK (source IN ('manual','connector','prior_year')),
      emission_factor_used NUMERIC,
      gwp_used NUMERIC,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS org_entities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      parent_id UUID REFERENCES org_entities(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('group','business_unit','subsidiary','plant','office')),
      name TEXT NOT NULL,
      code TEXT,
      country TEXT,
      equity NUMERIC,
      industry TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_org_entities_parent ON org_entities(parent_id);

CREATE INDEX IF NOT EXISTS idx_org_entities_org ON org_entities(org_id);

CREATE TABLE IF NOT EXISTS org_members (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      entity_id UUID REFERENCES org_entities(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('platform_admin','group_sustainability_officer','subsidiary_lead','plant_manager','data_contributor','auditor')),
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, email, entity_id)
    );

CREATE INDEX IF NOT EXISTS idx_org_members_entity ON org_members(entity_id);

CREATE INDEX IF NOT EXISTS idx_org_members_email ON org_members(email);

CREATE TABLE IF NOT EXISTS question_assignments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL DEFAULT 'gri',
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
      gri_code TEXT NOT NULL,
      line_item TEXT NOT NULL,
      unit TEXT,
      entity_id UUID REFERENCES org_entities(id) ON DELETE CASCADE,
      assignee_email TEXT NOT NULL,
      assignee_name TEXT NOT NULL,
      assignee_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      entry_modes JSONB NOT NULL DEFAULT '["Manual"]'::jsonb,
      used_mode TEXT,
      due_date DATE,
      status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (status IN ('not_started','in_progress','submitted','reviewed','approved','rejected')),
      value NUMERIC,
      comment TEXT,
      evidence_ids JSONB DEFAULT '[]'::jsonb,
      assigned_by TEXT,
      assigned_at TIMESTAMPTZ DEFAULT now(),
      last_updated TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_qa_assignee ON question_assignments(assignee_email);

CREATE INDEX IF NOT EXISTS idx_qa_entity ON question_assignments(entity_id);

CREATE INDEX IF NOT EXISTS idx_qa_status ON question_assignments(status);

CREATE INDEX IF NOT EXISTS idx_qa_framework ON question_assignments(framework_id);

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS formula TEXT;

CREATE TABLE IF NOT EXISTS workflow_role_assignment (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
      section TEXT,
      workflow_role TEXT NOT NULL CHECK (workflow_role IN ('AUTO','FM','SO','TL')),
      assigned_by UUID REFERENCES users(id),
      assigned_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(user_id, questionnaire_item_id, workflow_role)
    );

CREATE INDEX IF NOT EXISTS idx_wra_item
      ON workflow_role_assignment(questionnaire_item_id, workflow_role);

CREATE INDEX IF NOT EXISTS idx_wra_user
      ON workflow_role_assignment(user_id);

CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      recipient_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL,
      kind TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT,
      route TEXT,
      related_assignment_id UUID,
      read_at TIMESTAMPTZ,
      email_sent_at TIMESTAMPTZ,
      email_error TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ;

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_error TEXT;

CREATE INDEX IF NOT EXISTS idx_notifications_user_read
      ON notifications(recipient_user_id, read_at);

CREATE INDEX IF NOT EXISTS idx_notifications_org_created
      ON notifications(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_email_read
      ON notifications(recipient_email, read_at);

CREATE TABLE IF NOT EXISTS assignment_comments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      assignment_id UUID NOT NULL REFERENCES question_assignments(id) ON DELETE CASCADE,
      author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      author_email TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment','review_decision','approval_decision','rejection_reason','system')),
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE assignment_comments ADD COLUMN IF NOT EXISTS parent_comment_id UUID REFERENCES assignment_comments(id) ON DELETE CASCADE;

ALTER TABLE assignment_comments ADD COLUMN IF NOT EXISTS mentioned_user_ids UUID[] DEFAULT ARRAY[]::UUID[];

ALTER TABLE assignment_comments ADD COLUMN IF NOT EXISTS is_request_for_review BOOLEAN DEFAULT false;

ALTER TABLE assignment_comments ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

ALTER TABLE assignment_comments ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES users(id);

CREATE INDEX IF NOT EXISTS idx_comments_assignment ON assignment_comments(assignment_id, created_at);

CREATE INDEX IF NOT EXISTS idx_comments_parent ON assignment_comments(parent_comment_id);

CREATE INDEX IF NOT EXISTS idx_comments_unresolved ON assignment_comments(assignment_id, resolved_at) WHERE resolved_at IS NULL;

CREATE TABLE IF NOT EXISTS emission_factors (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      scope INTEGER NOT NULL CHECK (scope IN (1,2,3)),
      category TEXT NOT NULL,
      subcategory TEXT,
      fuel_or_activity TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'GLOBAL',
      unit TEXT NOT NULL,
      co2e_per_unit NUMERIC NOT NULL,
      co2_per_unit NUMERIC,
      ch4_per_unit NUMERIC,
      n2o_per_unit NUMERIC,
      source TEXT NOT NULL,
      source_version TEXT,
      valid_from DATE NOT NULL,
      valid_to DATE,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(scope, category, fuel_or_activity, region, source, source_version, valid_from)
    );

CREATE INDEX IF NOT EXISTS idx_ef_scope_category ON emission_factors(scope, category);

CREATE INDEX IF NOT EXISTS idx_ef_region ON emission_factors(region);

ALTER TABLE emission_factors ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

CREATE TABLE IF NOT EXISTS ai_ef_matches (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      vendor_name TEXT NOT NULL,
      spend_category TEXT,
      region TEXT,
      spend_amount NUMERIC,
      spend_currency TEXT,
      recommended_ef_id UUID REFERENCES emission_factors(id) ON DELETE SET NULL,
      recommended_ef_confidence NUMERIC,
      alternates JSONB DEFAULT '[]'::jsonb,
      reasoning TEXT,
      model TEXT NOT NULL,
      tokens_in INTEGER,
      tokens_out INTEGER,
      cached_tokens INTEGER,
      accepted BOOLEAN,
      accepted_by UUID REFERENCES users(id),
      accepted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_ai_ef_matches_org_vendor ON ai_ef_matches(org_id, vendor_name);

CREATE TABLE IF NOT EXISTS sso_connections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE UNIQUE,
      provider TEXT NOT NULL DEFAULT 'workos',
      connection_id TEXT NOT NULL,
      domain TEXT,
      is_active BOOLEAN DEFAULT true,
      auto_provision BOOLEAN DEFAULT true,
      default_role_slug TEXT DEFAULT 'viewer',
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_sso_connections_domain ON sso_connections(domain);

CREATE INDEX IF NOT EXISTS idx_sso_connections_connection_id ON sso_connections(connection_id);

CREATE TABLE IF NOT EXISTS scim_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL,
      default_role_slug TEXT DEFAULT 'viewer',
      is_active BOOLEAN DEFAULT true,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now(),
      last_used_at TIMESTAMPTZ
    );

ALTER TABLE users ADD COLUMN IF NOT EXISTS external_id TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS scim_managed BOOLEAN DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_external_id_per_org ON users(org_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS connector_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      source TEXT NOT NULL,
      description TEXT,
      scope INTEGER,
      category TEXT,
      mapping JSONB NOT NULL,
      required_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
      optional_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
      emission_factor_lookup JSONB,
      is_system BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(source, name)
    );

CREATE TABLE IF NOT EXISTS connector_imports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      template_id UUID REFERENCES connector_templates(id),
      file_name TEXT NOT NULL,
      rows_total INTEGER DEFAULT 0,
      rows_imported INTEGER DEFAULT 0,
      rows_failed INTEGER DEFAULT 0,
      status TEXT CHECK (status IN ('pending','processing','complete','failed')) DEFAULT 'pending',
      errors JSONB DEFAULT '[]'::jsonb,
      imported_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_connector_imports_org ON connector_imports(org_id, created_at DESC);

CREATE TABLE IF NOT EXISTS connector_connections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      display_name TEXT NOT NULL,
      auth_type TEXT NOT NULL CHECK (auth_type IN ('oauth2','api_key','basic','jwt')),
      credentials_enc TEXT NOT NULL,
      oauth_refresh_token_enc TEXT,
      oauth_access_token_enc TEXT,
      oauth_expires_at TIMESTAMPTZ,
      base_url TEXT,
      scopes JSONB DEFAULT '[]'::jsonb,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','active','error','disabled')),
      last_test_at TIMESTAMPTZ,
      last_test_result JSONB,
      last_sync_at TIMESTAMPTZ,
      last_sync_status TEXT,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, provider, display_name)
    );

CREATE INDEX IF NOT EXISTS idx_connector_connections_org ON connector_connections(org_id);

CREATE INDEX IF NOT EXISTS idx_connector_connections_provider ON connector_connections(org_id, provider);

CREATE TABLE IF NOT EXISTS connector_sync_runs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      connection_id UUID REFERENCES connector_connections(id) ON DELETE CASCADE,
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      started_at TIMESTAMPTZ DEFAULT now(),
      completed_at TIMESTAMPTZ,
      status TEXT DEFAULT 'running' CHECK (status IN ('running','complete','failed','cancelled')),
      rows_fetched INTEGER DEFAULT 0,
      rows_imported INTEGER DEFAULT 0,
      rows_failed INTEGER DEFAULT 0,
      error TEXT,
      details JSONB DEFAULT '{}'::jsonb
    );

CREATE INDEX IF NOT EXISTS idx_connector_sync_runs_conn ON connector_sync_runs(connection_id, started_at DESC);

ALTER TABLE connector_connections ADD COLUMN IF NOT EXISTS instance_url TEXT;

ALTER TABLE connector_connections ADD COLUMN IF NOT EXISTS account_id TEXT;

ALTER TABLE connector_connections ADD COLUMN IF NOT EXISTS config_json JSONB DEFAULT '{}'::jsonb;

ALTER TABLE connector_connections ADD COLUMN IF NOT EXISTS last_sync_error TEXT;

ALTER TABLE connector_connections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS oauth_state (
      state TEXT PRIMARY KEY,
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      redirect_uri TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_oauth_state_expires ON oauth_state(expires_at);

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS framework_id TEXT;

CREATE INDEX IF NOT EXISTS idx_qi_framework ON questionnaire_item(framework_id);

CREATE TABLE IF NOT EXISTS org_framework_enablement (
    org_id UUID NOT NULL,
    framework_id TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    enabled_by UUID,
    enabled_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (org_id, framework_id)
  );

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS section_zh TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS subsection_zh TEXT;

CREATE TABLE IF NOT EXISTS concept_mappings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      concept_key TEXT NOT NULL,
      framework_id TEXT NOT NULL,
      questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
      unit_conversion NUMERIC DEFAULT 1.0,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(concept_key, framework_id, questionnaire_item_id)
    );

CREATE INDEX IF NOT EXISTS idx_concept_mappings_concept ON concept_mappings(concept_key);

CREATE INDEX IF NOT EXISTS idx_concept_mappings_qi ON concept_mappings(questionnaire_item_id);

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS derived_from UUID REFERENCES data_value(id);

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS is_overridden BOOLEAN DEFAULT false;

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS formula TEXT;

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS computed_value NUMERIC;

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS computed_at TIMESTAMPTZ;

ALTER TABLE data_value ADD COLUMN IF NOT EXISTS xbrl_concept_id TEXT;

ALTER TABLE IF EXISTS data_value
    ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organisations(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_data_value_org
    ON data_value(org_id) WHERE org_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS concept_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    concept_key TEXT NOT NULL,
    framework_id TEXT NOT NULL,
    questionnaire_item_id UUID REFERENCES questionnaire_item(id) ON DELETE CASCADE,
    unit_conversion NUMERIC DEFAULT 1.0,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(concept_key, framework_id, questionnaire_item_id)
  );

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
      key TEXT PRIMARY KEY,
      window_start TIMESTAMPTZ NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_rate_limit_window ON rate_limit_buckets(window_start);

CREATE TABLE IF NOT EXISTS api_keys (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL,
      scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_by UUID REFERENCES users(id),
      is_active BOOLEAN DEFAULT true,
      expires_at TIMESTAMPTZ,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_api_keys_org ON api_keys(org_id, is_active);

CREATE TABLE IF NOT EXISTS user_preferences (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email_on_assignment BOOLEAN DEFAULT true,
      email_on_review_request BOOLEAN DEFAULT true,
      email_on_anomaly BOOLEAN DEFAULT true,
      digest_frequency TEXT DEFAULT 'daily' CHECK (digest_frequency IN ('none','daily','weekly')),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS ai_gap_analyses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL,
      reporting_year INTEGER NOT NULL,
      question TEXT,
      summary TEXT,
      missing_count INTEGER,
      raw_response JSONB,
      model TEXT,
      tokens_in INTEGER,
      tokens_out INTEGER,
      cached_tokens INTEGER,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_gap_analyses_org_framework
      ON ai_gap_analyses(org_id, framework_id, reporting_year, created_at DESC);

CREATE TABLE IF NOT EXISTS xbrl_footnotes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      data_value_id UUID REFERENCES data_value(id) ON DELETE CASCADE,
      footnote_text TEXT NOT NULL,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_xbrl_footnotes_value ON xbrl_footnotes(data_value_id);

CREATE TABLE IF NOT EXISTS pcaf_assets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      reporting_year INTEGER NOT NULL,
      asset_class TEXT NOT NULL CHECK (asset_class IN (
        'listed_equity', 'corporate_bond', 'business_loan', 'unlisted_equity',
        'project_finance', 'commercial_real_estate', 'mortgage',
        'motor_vehicle_loan', 'sovereign_debt'
      )),
      counterparty_name TEXT NOT NULL,
      counterparty_sector TEXT,
      counterparty_country TEXT,
      outstanding_amount NUMERIC NOT NULL,
      reporting_currency TEXT DEFAULT 'USD',
      total_value NUMERIC,
      total_value_basis TEXT,
      attribution_factor NUMERIC,
      reported_emissions_scope1 NUMERIC,
      reported_emissions_scope2 NUMERIC,
      reported_emissions_scope3 NUMERIC,
      estimated_emissions NUMERIC,
      emissions_basis TEXT,
      financed_emissions_scope1 NUMERIC,
      financed_emissions_scope2 NUMERIC,
      financed_emissions_scope3 NUMERIC,
      financed_emissions_total NUMERIC,
      data_quality_score INTEGER CHECK (data_quality_score BETWEEN 1 AND 5),
      data_quality_rationale TEXT,
      notes TEXT,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_pcaf_org_year ON pcaf_assets(org_id, reporting_year);

CREATE INDEX IF NOT EXISTS idx_pcaf_asset_class ON pcaf_assets(asset_class);

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS legal_name TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS thai_name TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS primary_color TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS secondary_color TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS logo_mark TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS headquarters TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS website TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_framework_id TEXT;

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS response_type TEXT;

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS narrative_body TEXT;

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS period_id UUID;

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS disclosure_position INTEGER;

ALTER TABLE activity_data ADD COLUMN IF NOT EXISTS source TEXT;

ALTER TABLE activity_data ADD COLUMN IF NOT EXISTS source_external_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_data_source_external
      ON activity_data(org_id, source_external_id)
      WHERE source_external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS material_topics (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL DEFAULT 'gri',
      topic_name TEXT NOT NULL,
      topic_category TEXT,
      linked_gri_codes JSONB DEFAULT '[]'::jsonb,
      impact_score INTEGER,
      financial_score INTEGER,
      likelihood INTEGER,
      severity INTEGER,
      time_horizon TEXT,
      is_material BOOLEAN DEFAULT false,
      threshold NUMERIC DEFAULT 3.0,
      dma_status TEXT DEFAULT 'identified',
      rationale TEXT,
      owner_email TEXT,
      assessed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, framework_id, topic_name)
    );

CREATE INDEX IF NOT EXISTS idx_material_topics_org ON material_topics(org_id, framework_id);

CREATE TABLE IF NOT EXISTS materiality_assessments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL DEFAULT 'gri',
      label TEXT NOT NULL,
      kind TEXT DEFAULT 'gri3',
      status TEXT DEFAULT 'draft',
      methodology TEXT,
      conducted_by TEXT,
      conducted_on DATE,
      stakeholders_engaged JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_materiality_assessments_org ON materiality_assessments(org_id);

CREATE TABLE IF NOT EXISTS reporting_periods (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL DEFAULT 'gri',
      year INTEGER NOT NULL,
      label TEXT NOT NULL,
      status TEXT DEFAULT 'setup' CHECK (status IN ('setup','active','locked','published','archived')),
      start_date DATE,
      end_date DATE,
      submission_deadline DATE,
      notes TEXT,
      locked_at TIMESTAMPTZ,
      locked_by UUID REFERENCES users(id),
      published_at TIMESTAMPTZ,
      published_by UUID REFERENCES users(id),
      publish_hash TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, framework_id, year)
    );

CREATE INDEX IF NOT EXISTS idx_reporting_periods_org ON reporting_periods(org_id, framework_id, year);

ALTER TABLE IF EXISTS reporting_periods
    ADD COLUMN IF NOT EXISTS reporting_year_id UUID REFERENCES reporting_year(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reporting_periods_year
    ON reporting_periods(reporting_year_id) WHERE reporting_year_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS org_targets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT NOT NULL DEFAULT 'gri',
      kind TEXT NOT NULL,
      label TEXT NOT NULL,
      scope_coverage TEXT,
      baseline_year INTEGER,
      baseline_value NUMERIC,
      baseline_unit TEXT,
      target_year INTEGER,
      target_reduction_pct NUMERIC,
      status TEXT DEFAULT 'draft',
      validated_by TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_org_targets_org ON org_targets(org_id, framework_id);

CREATE TABLE IF NOT EXISTS assurance_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      period_id UUID,
      requested_by UUID REFERENCES users(id),
      auditor_name TEXT,
      auditor_email TEXT NOT NULL,
      auditor_firm TEXT,
      opinion_type TEXT,
      isae_reference TEXT,
      notes TEXT,
      upload_token TEXT,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','signed','withdrawn')),
      signed_by TEXT,
      signed_at TIMESTAMPTZ,
      statement_pdf BYTEA,
      statement_sha256 TEXT,
      created_at TIMESTAMPTZ DEFAULT now()
    );

ALTER TABLE assurance_requests ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

ALTER TABLE assurance_requests ALTER COLUMN requested_at SET DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_assurance_requests_org ON assurance_requests(org_id);

CREATE INDEX IF NOT EXISTS idx_assurance_requests_token ON assurance_requests(upload_token) WHERE upload_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS report_artifacts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      period_id UUID,
      framework_id TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      pdf_content BYTEA,
      pdf_sha256 TEXT,
      pdf_size INTEGER,
      page_count INTEGER,
      is_draft BOOLEAN DEFAULT true,
      assurance_request_id UUID REFERENCES assurance_requests(id) ON DELETE SET NULL,
      anchor_receipt BYTEA,
      anchor_tip_hash TEXT,
      anchor_calendar_url TEXT,
      anchored_at TIMESTAMPTZ,
      verification_token TEXT UNIQUE,
      published_by UUID REFERENCES users(id),
      published_at TIMESTAMPTZ DEFAULT now(),
      metadata JSONB DEFAULT '{}'::jsonb
    );

CREATE INDEX IF NOT EXISTS idx_report_artifacts_org ON report_artifacts(org_id, framework_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_report_artifacts_period ON report_artifacts(period_id);

CREATE INDEX IF NOT EXISTS idx_report_artifacts_token ON report_artifacts(verification_token);

ALTER TABLE report_artifacts ADD COLUMN IF NOT EXISTS locale TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS name_zh TEXT;

ALTER TABLE organisations ADD COLUMN IF NOT EXISTS legal_name_zh TEXT;

CREATE TABLE IF NOT EXISTS report_share_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      report_id UUID REFERENCES report_artifacts(id) ON DELETE CASCADE,
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ,
      password_hash TEXT,
      is_active BOOLEAN DEFAULT true,
      view_count INTEGER DEFAULT 0,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_report_share_links_token ON report_share_links(token);

CREATE INDEX IF NOT EXISTS idx_report_share_links_org ON report_share_links(org_id);

CREATE TABLE IF NOT EXISTS published_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      framework_id TEXT,
      period TEXT,
      published_at TIMESTAMPTZ DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS saved_views (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      page TEXT NOT NULL,
      name TEXT NOT NULL,
      filters JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_shared BOOLEAN DEFAULT false,
      is_default BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_saved_views_user ON saved_views(user_id, page);

CREATE INDEX IF NOT EXISTS idx_saved_views_org ON saved_views(org_id, page);

CREATE TABLE IF NOT EXISTS anomaly_status (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      anomaly_key TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open','investigating','resolved','dismissed')),
      note TEXT,
      changed_by UUID REFERENCES users(id),
      changed_at TIMESTAMPTZ DEFAULT now(),
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(org_id, anomaly_key)
    );

CREATE INDEX IF NOT EXISTS idx_anomaly_status_org ON anomaly_status(org_id);

CREATE TABLE IF NOT EXISTS anomaly_suppressions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      assignment_id UUID REFERENCES question_assignments(id) ON DELETE CASCADE,
      anomaly_type TEXT NOT NULL,
      reason TEXT NOT NULL,
      suppressed_by UUID REFERENCES users(id),
      suppressed_at TIMESTAMPTZ DEFAULT now(),
      created_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE(assignment_id, anomaly_type)
    );

CREATE INDEX IF NOT EXISTS idx_anomaly_suppressions_org ON anomaly_suppressions(org_id);

CREATE TABLE IF NOT EXISTS chain_anchors (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      tip_hash TEXT NOT NULL,
      tip_block_number BIGINT,
      calendar_url TEXT,
      receipt BYTEA,
      receipt_size INTEGER,
      status TEXT DEFAULT 'pending' CHECK (status IN ('pending','submitted','anchored','failed')),
      error_message TEXT,
      anchored_at TIMESTAMPTZ DEFAULT now(),
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_chain_anchors_org ON chain_anchors(org_id, anchored_at DESC);

CREATE INDEX IF NOT EXISTS idx_chain_anchors_tip ON chain_anchors(org_id, tip_hash);

CREATE TABLE IF NOT EXISTS org_settings (
    org_id UUID PRIMARY KEY REFERENCES organisations(id) ON DELETE CASCADE,
    market TEXT NOT NULL DEFAULT 'global',
    data_residency_region TEXT,
    icp_number TEXT,
    mlps_level SMALLINT,
    cross_border_status TEXT,
    ai_enabled BOOLEAN NOT NULL DEFAULT true,
    ai_provider TEXT,
    timezone TEXT,
    currency TEXT,
    fiscal_year_end TEXT,
    listing_venues TEXT[],
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT
  );

CREATE TABLE IF NOT EXISTS org_notify_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    channel TEXT NOT NULL,
    label TEXT,
    webhook_url_enc TEXT NOT NULL,
    webhook_hint TEXT,
    secret_enc TEXT,
    enabled BOOLEAN NOT NULL DEFAULT true,
    kinds TEXT[],
    last_test_at TIMESTAMPTZ,
    last_test_ok BOOLEAN,
    last_test_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT,
    UNIQUE (org_id, channel)
  );

ALTER TABLE IF EXISTS users ADD COLUMN IF NOT EXISTS locale TEXT;

ALTER TABLE IF EXISTS notifications ADD COLUMN IF NOT EXISTS message_key TEXT;

ALTER TABLE IF EXISTS notifications ADD COLUMN IF NOT EXISTS params JSONB;

ALTER TABLE IF EXISTS notifications ADD COLUMN IF NOT EXISTS locale TEXT;

ALTER TABLE IF EXISTS anomalies ADD COLUMN IF NOT EXISTS ai_narrative_locale TEXT;

ALTER TABLE IF EXISTS ai_gap_analyses ADD COLUMN IF NOT EXISTS locale TEXT;

ALTER TABLE IF EXISTS ai_gap_analyses ADD COLUMN IF NOT EXISTS provider TEXT;

CREATE TABLE IF NOT EXISTS energy_attribute_certificates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    instrument_type TEXT NOT NULL,
    mwh NUMERIC NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    certificate_id TEXT,
    facility_id UUID,
    entity_id UUID,
    supplier TEXT,
    energy_source TEXT,
    province TEXT,
    evidence_id UUID,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT
  );

CREATE INDEX IF NOT EXISTS idx_eac_org_period
    ON energy_attribute_certificates(org_id, period_start, period_end);

CREATE TABLE IF NOT EXISTS carbon_credits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    standard TEXT NOT NULL,
    tco2e NUMERIC NOT NULL,
    vintage INTEGER,
    registry_id TEXT,
    project_name TEXT,
    project_type TEXT,
    retired BOOLEAN NOT NULL DEFAULT true,
    retired_on DATE,
    reporting_year INTEGER,
    purpose TEXT,
    evidence_id UUID,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT
  );

CREATE INDEX IF NOT EXISTS idx_carbon_credits_org_year
    ON carbon_credits(org_id, reporting_year);

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS definition TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS calc_method TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS cadence TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS data_owner_role TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS reviewer_role TEXT;

ALTER TABLE questionnaire_item ADD COLUMN IF NOT EXISTS approver_role TEXT;

ALTER TABLE question_assignments ADD COLUMN IF NOT EXISTS cadence TEXT;

CREATE TABLE IF NOT EXISTS anomaly_suppressions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL,
      assignment_id UUID NOT NULL,
      anomaly_type TEXT NOT NULL,   -- 'yoy_spike' | 'z_score_outlier' | 'unit_change' | etc.
      reason TEXT NOT NULL,
      suppressed_by UUID NOT NULL,
      suppressed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (assignment_id, anomaly_type)
    );

CREATE INDEX IF NOT EXISTS idx_anomaly_supp_org ON anomaly_suppressions(org_id, assignment_id);

CREATE TABLE IF NOT EXISTS assurance_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL,
      period_id UUID NOT NULL,
      requested_by UUID NOT NULL,
      auditor_name TEXT,
      auditor_email TEXT NOT NULL,
      auditor_firm TEXT,
      opinion_type TEXT,                  -- 'limited' | 'reasonable'
      isae_reference TEXT,                -- e.g. 'ISAE 3000 (Revised)'
      statement_pdf BYTEA,                -- the signed assurance statement itself
      statement_sha256 TEXT,
      signed_by TEXT,                     -- name of signing auditor
      signed_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'pending', -- pending | signed | rejected | withdrawn
      requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      upload_token TEXT UNIQUE,           -- token the auditor uses to upload (without platform auth)
      notes TEXT
    );

CREATE INDEX IF NOT EXISTS idx_assurance_period ON assurance_requests(org_id, period_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_assurance_token ON assurance_requests(upload_token) WHERE upload_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS report_artifacts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL,
      period_id UUID NOT NULL,
      framework_id TEXT NOT NULL,
      version INT NOT NULL DEFAULT 1,
      pdf_content BYTEA NOT NULL,
      pdf_sha256 TEXT NOT NULL,
      pdf_size INT NOT NULL,
      page_count INT,
      is_draft BOOLEAN NOT NULL DEFAULT true,  -- lifts to false once assurance signed
      assurance_request_id UUID,
      anchor_receipt BYTEA,                    -- OpenTimestamps .ots receipt (172 bytes partial)
      anchor_tip_hash TEXT,                    -- the SHA-256 submitted to OTS
      anchor_calendar_url TEXT,                -- 'https://a.pool.opentimestamps.org/digest'
      anchored_at TIMESTAMPTZ,
      verification_token TEXT UNIQUE NOT NULL, -- public, shareable (e.g. /verify/abc123)
      published_by UUID NOT NULL,
      published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      metadata JSONB
    );

CREATE INDEX IF NOT EXISTS idx_report_period ON report_artifacts(org_id, period_id, version DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_report_verification ON report_artifacts(verification_token);

CREATE TABLE IF NOT EXISTS saved_views (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE CASCADE,
      page TEXT NOT NULL,
      name TEXT NOT NULL,
      filters JSONB NOT NULL,
      is_default BOOLEAN DEFAULT false,
      is_shared BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_saved_views_user_page ON saved_views(user_id, page);

CREATE INDEX IF NOT EXISTS idx_saved_views_org_shared ON saved_views(org_id, is_shared) WHERE is_shared = true;

CREATE TABLE IF NOT EXISTS report_share_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      report_id UUID,
      token TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ,
      password_hash TEXT,
      view_count INTEGER DEFAULT 0,
      created_by UUID REFERENCES users(id),
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_share_links_token ON report_share_links(token);

CREATE TABLE IF NOT EXISTS anomaly_status (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
      anomaly_key TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open','investigating','resolved','dismissed')),
      note TEXT,
      changed_by UUID REFERENCES users(id),
      changed_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE (org_id, anomaly_key)
    );

CREATE INDEX IF NOT EXISTS idx_anomaly_status_org ON anomaly_status(org_id, status);
