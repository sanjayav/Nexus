/**
 * Contract of the /api/org registries (server/org/registry.ts): every view and
 * action has a schema pinned to its name and a known permission rule, and the
 * public (sessionless) entries are exactly the reviewed list below.
 */
import { describe, it, expect } from 'vitest'
import { orgActions, orgViews, publicOrgActions, publicOrgViews } from '../../../server/org/registry'
import { publicEntries, registryProblems, type RegistryUnderTest } from './registry-contract'

const ORG_REGISTRIES: RegistryUnderTest[] = [
  { label: 'orgViews', registry: orgViews, key: 'view', isPublic: false },
  { label: 'orgActions', registry: orgActions, key: 'action', isPublic: false },
  { label: 'publicOrgViews', registry: publicOrgViews, key: 'view', isPublic: true },
  { label: 'publicOrgActions', registry: publicOrgActions, key: 'action', isPublic: true },
]

/**
 * Reviewed public entries. The assurance provider has no account; the
 * one-shot upload_token authorises both steps, each with per-IP and per-token
 * rate limits and a 10 MB PDF cap. assurance-statement-upload-url issues a
 * signed upload URL only for a pending request; submit-assurance-statement
 * reads that object back under a key rebuilt from the token's request.
 */
const REVIEWED_PUBLIC = [
  'publicOrgActions.assurance-statement-upload-url',
  'publicOrgActions.submit-assurance-statement',
]

describe('/api/org registries', () => {
  it('every entry has a schema pinned to its name and a known permission rule', () => {
    expect(ORG_REGISTRIES.flatMap(registryProblems)).toEqual([])
  })

  it('public entries are exactly the reviewed list', () => {
    expect(publicEntries(ORG_REGISTRIES)).toEqual(REVIEWED_PUBLIC)
  })

  it('a name is a view or an action, never both, and never both public and signed-in', () => {
    const views = Object.keys(orgViews)
    const actions = Object.keys(orgActions)
    expect(views.filter((v) => actions.includes(v))).toEqual([])
    expect(Object.keys(publicOrgActions).filter((a) => actions.includes(a))).toEqual([])
    expect(Object.keys(publicOrgViews).filter((v) => views.includes(v))).toEqual([])
  })

  it('the routes the SPA calls are all registered', () => {
    for (const v of [
      'entities',
      'members',
      'assignments',
      'my-assignments',
      'periods',
      'comments',
      'notification-count',
      'content-index',
      'disclosure-standard',
      'questions',
      'tenant-brand',
      'enabled-frameworks',
      'targets',
      'material-topics',
      'assurance-requests',
      'assurance-upload-link',
      'historical-reference',
      'anomaly-scan',
      'saved-views',
    ]) {
      expect(orgViews, v).toHaveProperty([v])
    }
    for (const a of [
      'add-entity',
      'update-entity',
      'remove-entity',
      'add-assignment',
      'update-assignment',
      'chase-assignment',
      'remove-assignment',
      'create-period',
      'transition-period',
      'add-comment',
      'resolve-comment',
      'reopen-comment',
      'mark-notification-read',
      'save-view',
      'delete-saved-view',
      'request-assurance',
      'withdraw-assurance',
      'rotate-upload-token',
      'suppress-anomaly',
      'restore-anomaly',
      'update-anomaly-status',
      'finalize-materiality',
    ]) {
      expect(orgActions, a).toHaveProperty([a])
    }
  })
})
