-- 0002_access_unification — one role model (shared/access).
--
-- Before: permissions came from user_roles → roles (five legacy slugs: admin,
-- team-lead, analyst, viewer, auditor, plus patch-roles' additions) while the
-- UI and queue scoping read a second, free-standing org_members.role text
-- column (CHECK of six RBAC slugs). The two disagreed (e.g. a 'team-lead'
-- user shown as 'group_sustainability_officer').
--
-- After:
--   • roles/user_roles is the only source of permissions. Role slugs are the
--     shared/access catalogue; legacy slugs are renamed (admin → platform_admin,
--     team-lead → subsidiary_lead, analyst → plant_manager).
--   • org_members.role is an FK to roles(org_id, slug) — same vocabulary, and
--     for members linked to a user it mirrors that user's most senior role.
--     Authorization never reads it; it is entity-scope metadata.
--   • No privilege is widened: a user who already has roles keeps exactly
--     those (renamed); org_members is aligned to them, never the reverse.
--     Members without any role get the role their membership named.
--   • platform_operators: Nexus staff outside every tenant.
-- Role → permission links for system roles are written by the reference seed
-- (db/seeds/reference/access.ts) from shared/access.

ALTER TABLE org_members DROP CONSTRAINT IF EXISTS org_members_role_check;

-- 1. Legacy slugs → canonical, per org. Rename when the canonical row is
--    absent; otherwise move the grants onto it and drop the legacy row.
CREATE TEMP TABLE _legacy_role_map (legacy TEXT PRIMARY KEY, canonical TEXT NOT NULL, name TEXT NOT NULL) ON COMMIT DROP;
INSERT INTO _legacy_role_map VALUES
  ('admin', 'platform_admin', 'Platform Admin'),
  ('team-lead', 'subsidiary_lead', 'Subsidiary Lead'),
  ('analyst', 'plant_manager', 'Plant Manager');

INSERT INTO user_roles (user_id, role_id, assigned_at, assigned_by)
SELECT ur.user_id, c.id, ur.assigned_at, ur.assigned_by
  FROM user_roles ur
  JOIN roles l ON l.id = ur.role_id
  JOIN _legacy_role_map m ON m.legacy = l.slug
  JOIN roles c ON c.org_id IS NOT DISTINCT FROM l.org_id AND c.slug = m.canonical
ON CONFLICT DO NOTHING;

DELETE FROM roles l
 USING _legacy_role_map m, roles c
 WHERE l.slug = m.legacy
   AND c.org_id IS NOT DISTINCT FROM l.org_id
   AND c.slug = m.canonical;

UPDATE roles r
   SET slug = m.canonical, name = m.name, is_system = true
  FROM _legacy_role_map m
 WHERE r.slug = m.legacy;

-- 2. Every role named by a membership exists as a roles row in that org.
INSERT INTO roles (org_id, name, slug, description, is_system)
SELECT DISTINCT m.org_id, initcap(replace(m.role, '_', ' ')), m.role, NULL, true
  FROM org_members m
 WHERE m.org_id IS NOT NULL
ON CONFLICT (org_id, slug) DO NOTHING;

-- 3. Members linked to a user who holds no role at all get the membership's role.
INSERT INTO user_roles (user_id, role_id)
SELECT DISTINCT m.user_id, r.id
  FROM org_members m
  JOIN roles r ON r.org_id = m.org_id AND r.slug = m.role
 WHERE m.user_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = m.user_id)
ON CONFLICT DO NOTHING;

-- 4. Align memberships with the user's most senior role (ranks frozen from
--    shared/access/roles.ts at the time of writing).
WITH ranked AS (
  SELECT DISTINCT ON (ur.user_id) ur.user_id, r.slug
    FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    JOIN users u ON u.id = ur.user_id AND u.org_id IS NOT DISTINCT FROM r.org_id
   ORDER BY ur.user_id,
            CASE r.slug
              WHEN 'platform_admin' THEN 90
              WHEN 'group_sustainability_officer' THEN 70
              WHEN 'report_owner' THEN 70
              WHEN 'board_signatory' THEN 60
              WHEN 'subsidiary_lead' THEN 50
              WHEN 'plant_manager' THEN 40
              WHEN 'section_author' THEN 30
              WHEN 'narrative_owner' THEN 30
              WHEN 'data_contributor' THEN 20
              WHEN 'auditor' THEN 10
              WHEN 'viewer' THEN 10
              ELSE 0
            END DESC,
            r.slug
)
UPDATE org_members m
   SET role = ranked.slug
  FROM ranked
 WHERE m.user_id = ranked.user_id
   AND m.role IS DISTINCT FROM ranked.slug;

-- 5. One vocabulary, enforced.
ALTER TABLE org_members
  ADD CONSTRAINT org_members_role_fkey FOREIGN KEY (org_id, role)
  REFERENCES roles(org_id, slug) ON UPDATE CASCADE ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role_id);

-- 6. Platform operators — Nexus staff, outside every tenant. Holding a row
--    here adds the platform.* permissions (shared/access) to the session.
--    No API writes this table; grant with SQL, audited by the operator.
CREATE TABLE IF NOT EXISTS platform_operators (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  note TEXT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
