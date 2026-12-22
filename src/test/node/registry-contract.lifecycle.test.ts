/**
 * Contract of the /api/reports, /api/workflow, /api/blockchain and
 * /api/platform/tenants registries: every view and action has a schema pinned
 * to its name and a known permission rule, and the public (sessionless)
 * entries are exactly the reviewed list below.
 */
import { describe, it, expect } from 'vitest'
import { reportViews } from '../../../server/reports/views'
import { reportActions } from '../../../server/reports/actions'
import { publicReportViews } from '../../../server/reports/public'
import { publicWorkflowViews, workflowActions, workflowViews } from '../../../server/workflow/registry'
import { ledgerActions, ledgerViews } from '../../../server/ledger/blockchain'
import { tenantActions, tenantViews } from '../../../server/platform/tenants/registry'
import { PUBLIC_REPORT_VIEWS, reportActionSchema } from '../../../shared/contracts/reports'
import { publicEntries, registryProblems, type RegistryUnderTest } from './registry-contract'

const LIFECYCLE_REGISTRIES: RegistryUnderTest[] = [
  { label: 'reportViews', registry: reportViews, key: 'view', isPublic: false },
  { label: 'reportActions', registry: reportActions, key: 'action', isPublic: false },
  { label: 'publicReportViews', registry: publicReportViews, key: 'view', isPublic: true },
  { label: 'workflowViews', registry: workflowViews, key: 'view', isPublic: false },
  { label: 'workflowActions', registry: workflowActions, key: 'action', isPublic: false },
  { label: 'publicWorkflowViews', registry: publicWorkflowViews, key: 'view', isPublic: true },
  { label: 'ledgerViews', registry: ledgerViews, key: 'view', isPublic: false },
  { label: 'ledgerActions', registry: ledgerActions, key: 'action', isPublic: false },
  { label: 'tenantViews', registry: tenantViews, key: 'view', isPublic: false },
  { label: 'tenantActions', registry: tenantActions, key: 'action', isPublic: false },
]

/**
 * Reviewed public entries.
 *   publicReportViews.verify   QR codes printed in frozen reports; the verification token is the capability.
 *   publicReportViews.public   share links; the link token (and optional password, 20/min/IP fail-closed) is the capability.
 *   publicWorkflowViews.evidence-file  a 60-second purpose JWT bound to one evidence id and user, re-checked against the account.
 */
const REVIEWED_PUBLIC = ['publicReportViews.public', 'publicReportViews.verify', 'publicWorkflowViews.evidence-file']

describe('lifecycle registries (reports, workflow, ledger, platform tenants)', () => {
  it('every entry has a schema pinned to its name and a known permission rule', () => {
    expect(LIFECYCLE_REGISTRIES.flatMap(registryProblems)).toEqual([])
  })

  it('public entries are exactly the reviewed list', () => {
    expect(publicEntries(LIFECYCLE_REGISTRIES)).toEqual(REVIEWED_PUBLIC)
    expect(Object.keys(publicReportViews).sort()).toEqual([...PUBLIC_REPORT_VIEWS].sort())
  })

  it('platform console entries all require platform.tenants', () => {
    for (const r of [tenantViews, tenantActions]) {
      for (const [name, e] of Object.entries(r)) expect(e.permission, name).toBe('platform.tenants')
    }
  })

  it('publishing, share links and anchoring need their privileged permission', () => {
    for (const a of ['publish', 'create-share-link', 'revoke-share-link'] as const) {
      expect(reportActions[a].permission, a).toEqual({ allOf: ['reports.view', 'reports.publish'] })
    }
    expect(ledgerActions['anchor-tip'].permission).toBe('reports.publish')
    for (const [name, e] of Object.entries(reportViews)) expect(e.permission, name).toBe('reports.view')
  })

  it('every report action in the shared contract is registered, and nothing else', () => {
    const contract = reportActionSchema.options.map((o) => o.shape.action.value).sort()
    expect(Object.keys(reportActions).sort()).toEqual(contract)
  })

  it('publish takes no client origin: public links come from APP_BASE_URL only', () => {
    const parsed = reportActions.publish.schema.parse({
      action: 'publish',
      id: '00000000-0000-4000-8000-000000000001',
      base_url: 'https://evil.example',
    })
    expect(parsed).not.toHaveProperty('base_url')
  })

  it('the routes the SPA calls are all registered', () => {
    for (const v of [
      'list',
      'people',
      'detail',
      'sources',
      'preview',
      'version',
      'version-pdf',
      'artifacts',
      'artifact-pdf',
      'artifact-docx',
      'impact',
      'history',
    ]) {
      expect(reportViews, v).toHaveProperty([v])
    }
    for (const v of [
      'tree',
      'historical',
      'evidence',
      'evidence-link',
      'evidence-file',
      'approved-values',
      'approval',
      'assignment-history',
      'tasks',
    ]) {
      expect(workflowViews, v).toHaveProperty([v])
    }
    for (const a of [
      'upload-evidence',
      'evidence-upload-url',
      'confirm-evidence-upload',
      'remove-evidence',
      'create-task',
    ]) {
      expect(workflowActions, a).toHaveProperty([a])
    }
    for (const v of ['trail', 'hash', 'verify', 'anchors', 'anchor-receipt', 'records'])
      expect(ledgerViews, v).toHaveProperty([v])
    for (const a of ['anchor-tip', 'emit', 'create-record']) expect(ledgerActions, a).toHaveProperty([a])
    for (const v of ['list', 'meta', 'audit', 'detail', 'support']) expect(tenantViews, v).toHaveProperty([v])
    for (const a of [
      'provision',
      'suspend',
      'reactivate',
      'resend-invite',
      'extend-trial',
      'request-support',
      'convert-to-full',
    ]) {
      expect(tenantActions, a).toHaveProperty([a])
    }
  })
})
