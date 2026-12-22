import type { VercelRequest, VercelResponse } from '@vercel/node'
import crypto from 'crypto'
import * as bcrypt from 'bcryptjs'
import { cors } from '../../../../server/http/cors.js'
import { describeError, log } from '../../../../server/http/log.js'
import { getDb } from '../../../../server/platform/db.js'
import {
  countOrgUsers,
  createScimUser,
  scimUsersByEmail,
  scimUsersByExternalId,
  scimUsersPage,
  type ScimUserDbRow,
} from '../../../../server/auth/repo.js'
import { authenticateScim, scimJson, scimError, toScimUser, isScimJsonBody } from '../../../../server/auth/scim.js'

function parseFilter(filter: string | undefined): { userName?: string; externalId?: string } | null {
  if (!filter) return {}
  // Support only `userName eq "x"` and `externalId eq "x"` — the bare minimum
  // for Azure AD / Okta to resolve users before create / update.
  const m = filter.match(/^\s*(userName|externalId)\s+eq\s+"([^"]+)"\s*$/i)
  const [, attr, value] = m ?? []
  if (!attr || !value) return null
  const field = attr.toLowerCase() === 'username' ? 'userName' : 'externalId'
  return { [field]: value }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res, req)
  if (req.method === 'OPTIONS') return res.status(204).end()

  const session = await authenticateScim(req, res)
  if (!session) return

  const sql = getDb()

  try {
    if (req.method === 'GET') {
      const filterStr = (req.query.filter as string | undefined) ?? undefined
      const startIndex = Math.max(1, parseInt((req.query.startIndex as string) ?? '1', 10) || 1)
      const count = Math.min(200, Math.max(0, parseInt((req.query.count as string) ?? '50', 10) || 50))
      const parsed = parseFilter(filterStr)
      if (parsed === null) {
        return scimError(res, 400, `Unsupported filter: ${filterStr}`, 'invalidFilter')
      }

      let rows: ScimUserDbRow[]
      let total: number
      if (parsed.userName) {
        rows = await scimUsersByEmail(sql, session.orgId, parsed.userName)
        total = rows.length
      } else if (parsed.externalId) {
        rows = await scimUsersByExternalId(sql, session.orgId, parsed.externalId)
        total = rows.length
      } else {
        total = await countOrgUsers(sql, session.orgId)
        rows = await scimUsersPage(sql, session.orgId, count, startIndex - 1)
      }

      const resources = rows.map((r) => toScimUser(r))
      return scimJson(res, 200, {
        schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
        totalResults: total,
        startIndex,
        itemsPerPage: resources.length,
        Resources: resources,
      })
    }

    if (req.method === 'POST') {
      if (!isScimJsonBody(req)) return scimError(res, 415, 'Expected application/scim+json body')
      const body = (req.body ?? {}) as Record<string, unknown>
      const userName = typeof body.userName === 'string' ? body.userName.trim() : ''
      if (!userName) return scimError(res, 400, 'userName is required', 'invalidValue')
      const externalId = typeof body.externalId === 'string' ? body.externalId : null
      const active = body.active === undefined ? true : Boolean(body.active)
      const name = body.name && typeof body.name === 'object' ? (body.name as Record<string, string>) : {}
      const emails = Array.isArray(body.emails) ? (body.emails as Array<{ value?: string; primary?: boolean }>) : []
      const primaryEmail = emails.find((e) => e.primary)?.value ?? emails[0]?.value ?? userName
      const emailLower = String(primaryEmail).toLowerCase().trim()
      const fullName =
        (name.formatted as string) || [name.givenName, name.familyName].filter(Boolean).join(' ').trim() || emailLower

      // Lookup by externalId first (IdP-stable), then by email within org.
      let existing: ScimUserDbRow[] = []
      if (externalId) existing = await scimUsersByExternalId(sql, session.orgId, externalId)
      if (existing.length === 0) existing = await scimUsersByEmail(sql, session.orgId, emailLower)

      if (existing.length > 0) {
        // 409 per RFC 7644 §3.3 when uniqueness conflict — Azure AD treats this as "use existing".
        return scimError(res, 409, 'User already exists', 'uniqueness')
      }

      // Hash a random placeholder password — SCIM-managed users sign in via SSO.
      const placeholder = bcrypt.hashSync(crypto.randomBytes(24).toString('base64url'), 10)
      const created = await createScimUser(sql, {
        orgId: session.orgId,
        email: emailLower,
        name: fullName,
        passwordHash: placeholder,
        active,
        externalId,
        defaultRoleSlug: session.defaultRoleSlug,
      })
      const newId = created.id

      res.setHeader('Location', `/scim/v2/Users/${newId}`)
      return scimJson(res, 201, toScimUser(created))
    }

    return scimError(res, 405, 'Method not allowed')
  } catch (err: unknown) {
    // Never echo database text (constraint names reveal which addresses exist elsewhere).
    log.error('scim_users_failed', describeError(err))
    return scimError(res, 500, 'Internal server error')
  }
}
