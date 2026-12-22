/**
 * The public demo: one shared organisation (organisations.is_public_demo,
 * migration 0506) that anyone may explore from the sign-in page without a
 * password (api/auth/demo.ts, contract in shared/contracts/auth.ts).
 *
 *   - The personas are the demo organisation's active users, never Nexus
 *     staff (platform_operators), each labelled with its most senior system role.
 *   - A demo session is a normal session for the persona, marked `demo` in the
 *     token (server/auth/tokens.ts): 2 hours, refreshable for 12.
 *   - Everything a demo session does is read-only: the organisation flag (or
 *     the token's `demo` claim) makes server/auth/principal.ts set
 *     readOnly.reason = 'public_demo', and the kernel answers every mutation
 *     outside DEMO_READ_ONLY_ALLOWLIST with 403 `demo_read_only`.
 *   - Issuing a demo session writes nothing to the shared organisation (no
 *     last_login, no audit row); it is logged with the persona's user id only.
 *
 * `PUBLIC_DEMO=off` turns the entry off for a deployment (the organisation
 * stays read-only).
 */
import type { Sql } from '../platform/db.js'
import { orgRegion } from '../platform/db.js'
import { httpError } from '../http/errors.js'
import { log } from '../http/log.js'
import type { Locale } from '../i18n/messages.js'
import { primaryRole } from '../../shared/access/index.js'
import type { DemoPersonaDto, PublicDemoDto } from '../../shared/contracts/auth.js'
import { issueSession } from './tokens.js'
import { loadSessionUser, type SessionUser } from './sessionUser.js'

/** False when the deployment sets PUBLIC_DEMO=off. */
export function publicDemoEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.PUBLIC_DEMO ?? '').trim().toLowerCase() !== 'off'
}

interface PersonaRow {
  id: string
  name: string
  email: string
  org_id: string
  region: string | null
  slugs: Array<string | null> | null
  role_names: Array<string | null> | null
}

/** Active, non-operator users of the public demo organisation (one of them when `userId` is given). */
async function personaRows(sql: Sql, userId: string | null): Promise<PersonaRow[]> {
  return (await sql`
    SELECT u.id, u.name, u.email, o.id AS org_id, o.region,
           ARRAY(SELECT DISTINCT r.slug FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
                  WHERE ur.user_id = u.id) AS slugs,
           ARRAY(SELECT DISTINCT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.org_id = u.org_id
                  WHERE ur.user_id = u.id) AS role_names
      FROM users u
      JOIN organisations o ON o.id = u.org_id
     WHERE COALESCE((to_jsonb(o)->>'is_public_demo')::boolean, false)
       AND o.kind = 'tenant' AND o.status <> 'suspended'
       AND COALESCE(u.is_active, true)
       AND NOT EXISTS (SELECT 1 FROM platform_operators po WHERE po.user_id = u.id)
       AND (${userId}::uuid IS NULL OR u.id = ${userId}::uuid)
     ORDER BY u.name
  `) as PersonaRow[]
}

const strings = (xs: Array<string | null> | null): string[] => (xs ?? []).filter((x): x is string => Boolean(x))

function persona(row: PersonaRow, locale: Locale): (DemoPersonaDto & { rank: number }) | null {
  const role = primaryRole(strings(row.slugs))
  const custom = strings(row.role_names)[0]
  // A user without any role would sign in to an empty app: not a persona.
  if (!role && !custom) return null
  return {
    id: row.id,
    name: row.name,
    role: role?.slug ?? null,
    roleLabel: role ? (locale === 'zh' ? role.nameZh : role.name) : (custom ?? ''),
    rank: role?.rank ?? 0,
  }
}

/** GET /api/auth/demo: whether the demo is open and who can be explored, most senior role first. */
export async function publicDemo(sql: Sql, locale: Locale): Promise<PublicDemoDto> {
  if (!publicDemoEnabled()) return { enabled: false, personas: [] }
  const personas = (await personaRows(sql, null))
    .map((r) => persona(r, locale))
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name))
    .map(({ rank: _rank, ...p }) => p)
  return { enabled: personas.length > 0, personas }
}

/**
 * POST /api/auth/demo: a read-only demo session for one persona. A user id
 * outside the demo organisation, an inactive user and Nexus staff all answer
 * 404 demo_persona_not_found, so the endpoint never says who exists.
 */
export async function issueDemoSession(
  sql: Sql,
  userId: string,
  requestId?: string,
): Promise<{ token: string; expiresAt: string; user: SessionUser }> {
  if (!publicDemoEnabled()) throw httpError.notFound('demo_unavailable')
  const row = (await personaRows(sql, userId)).at(0)
  if (!row || !persona(row, 'en')) throw httpError.notFound('demo_persona_not_found')
  const session = await issueSession(
    sql,
    { sub: row.id, org: row.org_id, email: row.email, org_region: orgRegion(row.region) },
    undefined,
    { demo: true },
  )
  const user = await loadSessionUser(sql, row.id)
  if (!user) throw httpError.notFound('demo_persona_not_found')
  log.info('public demo session issued', { requestId, userId: row.id })
  return { token: session.token, expiresAt: session.expiresAt, user }
}
