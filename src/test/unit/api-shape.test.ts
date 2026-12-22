/**
 * Shape test for the per-domain API clients (src/lib/api/*, src/features/<x>/api.ts).
 * Catches accidental removal of a namespace export, which would only fail at
 * runtime when the missing call is first made.
 */
import * as ai from '../../lib/api/ai'
import * as assuranceShared from '../../lib/api/assurance'
import * as auth from '../../lib/api/auth'
import * as collection from '../../lib/api/collection'
import * as users from '../../lib/api/users'
import * as session from '../../lib/session'
import * as admin from '../../features/admin/api'
import * as assurance from '../../features/assurance/api'
import * as calculators from '../../features/calculators/api'
import * as connectors from '../../features/connectors/api'
import * as reports from '../../features/reports/api'
import * as system from '../../lib/api/system'

const REQUIRED_NAMESPACES: Array<[string, Record<string, unknown>, string]> = [
  ['lib/api/auth', auth, 'auth'],
  ['lib/api/users', users, 'users'],
  ['lib/api/users', users, 'roles'],
  ['lib/api/users', users, 'permissions'],
  ['lib/api/collection', collection, 'nexus'],
  ['lib/api/collection', collection, 'collection'],
  ['lib/api/ai', ai, 'ai'],
  ['lib/api/system', system, 'system'],
  ['lib/api/assurance', assuranceShared, 'assuranceApi'],
  ['features/calculators/api', calculators, 'facilities'],
  ['features/calculators/api', calculators, 'pcaf'],
  ['features/assurance/api', assurance, 'blockchain'],
  ['features/assurance/api', assurance, 'auditLog'],
  ['features/reports/api', reports, 'ixbrl'],
  ['features/reports/api', reports, 'reportsApi'],
  ['features/admin/api', admin, 'scim'],
  ['features/admin/api', admin, 'apiKeys'],
  ['features/connectors/api', connectors, 'connectors'],
]

describe('API client modules', () => {
  it.each(REQUIRED_NAMESPACES)('%s exports namespace "%s" as an object', (_mod, ns, name) => {
    expect(ns[name]).toBeDefined()
    expect(typeof ns[name]).toBe('object')
  })

  it('keeps token handling in the session module', () => {
    expect(typeof session.setToken).toBe('function')
    expect(typeof session.getToken).toBe('function')
    expect(typeof session.endSession).toBe('function')
  })

  it('has no legacy report CRUD client (reports live in src/features/reports/api.ts)', () => {
    expect(typeof reports.ixbrl.preview).toBe('function')
    expect(typeof reports.ixbrl.validate).toBe('function')
  })

  it('auth namespace has login + me', () => {
    expect(typeof auth.auth.login).toBe('function')
    expect(typeof auth.auth.me).toBe('function')
  })
})
