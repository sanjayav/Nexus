/**
 * Every permission the API enforces exists in shared/access — read from the
 * registries and route modules themselves, not from source text.
 *
 *   - every entry of every action / view registry (server/http/registry.ts):
 *     its rule's keys are catalogue permissions; 'public' only in public
 *     registries, 'member' only in session registries;
 *   - every endpoint of every api/ route module (route .meta): its permissions
 *     are catalogue permissions;
 *   - the list of registries below is complete: any `… satisfies Registry<…>` /
 *     `: Registry<…>` / `PublicRegistry` export in server/** must appear here,
 *     so a new registry cannot escape the scan.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { requiredOf, type Registry } from '../../../server/http/registry'
import { PERMISSIONS, PLATFORM_PERMISSIONS, TENANT_PERMISSIONS } from '../../../shared/access'

const ROOT = process.cwd()
const KNOWN = new Set<string>(PERMISSIONS)

interface Listed {
  file: string
  name: string
  kind: 'session' | 'operator' | 'public'
  load: () => Promise<Registry<never>>
}

const pick = (m: Record<string, unknown>, name: string) => m[name] as Registry<never>

const REGISTRIES: Listed[] = [
  {
    file: 'server/org/registry.ts',
    name: 'orgViews',
    kind: 'session',
    load: async () => pick(await import('../../../server/org/registry'), 'orgViews'),
  },
  {
    file: 'server/org/registry.ts',
    name: 'orgActions',
    kind: 'session',
    load: async () => pick(await import('../../../server/org/registry'), 'orgActions'),
  },
  {
    file: 'server/org/registry.ts',
    name: 'publicOrgActions',
    kind: 'public',
    load: async () => pick(await import('../../../server/org/registry'), 'publicOrgActions'),
  },
  {
    file: 'server/org/registry.ts',
    name: 'publicOrgViews',
    kind: 'public',
    load: async () => pick(await import('../../../server/org/registry'), 'publicOrgViews'),
  },
  {
    file: 'server/reports/views.ts',
    name: 'reportViews',
    kind: 'session',
    load: async () => pick(await import('../../../server/reports/views'), 'reportViews'),
  },
  {
    file: 'server/reports/actions.ts',
    name: 'reportActions',
    kind: 'session',
    load: async () => pick(await import('../../../server/reports/actions'), 'reportActions'),
  },
  {
    file: 'server/reports/public.ts',
    name: 'publicReportViews',
    kind: 'public',
    load: async () => pick(await import('../../../server/reports/public'), 'publicReportViews'),
  },
  {
    file: 'server/workflow/registry.ts',
    name: 'workflowViews',
    kind: 'session',
    load: async () => pick(await import('../../../server/workflow/registry'), 'workflowViews'),
  },
  {
    file: 'server/workflow/registry.ts',
    name: 'workflowActions',
    kind: 'session',
    load: async () => pick(await import('../../../server/workflow/registry'), 'workflowActions'),
  },
  {
    file: 'server/workflow/registry.ts',
    name: 'publicWorkflowViews',
    kind: 'public',
    load: async () => pick(await import('../../../server/workflow/registry'), 'publicWorkflowViews'),
  },
  {
    file: 'server/ledger/blockchain.ts',
    name: 'ledgerViews',
    kind: 'session',
    load: async () => pick(await import('../../../server/ledger/blockchain'), 'ledgerViews'),
  },
  {
    file: 'server/ledger/blockchain.ts',
    name: 'ledgerActions',
    kind: 'session',
    load: async () => pick(await import('../../../server/ledger/blockchain'), 'ledgerActions'),
  },
  {
    file: 'server/setup/checklist.ts',
    name: 'setupActions',
    kind: 'session',
    load: async () => pick(await import('../../../server/setup/checklist'), 'setupActions'),
  },
  {
    file: 'server/platform/tenants/registry.ts',
    name: 'tenantViews',
    kind: 'operator',
    load: async () => pick(await import('../../../server/platform/tenants/registry'), 'tenantViews'),
  },
  {
    file: 'server/platform/tenants/registry.ts',
    name: 'tenantActions',
    kind: 'operator',
    load: async () => pick(await import('../../../server/platform/tenants/registry'), 'tenantActions'),
  },
]

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name === '_fonts' || name === 'node_modules') continue
      walk(p, out)
    } else if (/\.tsx?$/.test(name)) out.push(p)
  }
  return out
}
const rel = (f: string) => relative(ROOT, f).split('\\').join('/')

/** `export const NAME …` whose declaration is typed or checked as a registry. */
function declaredRegistries(): string[] {
  const found: string[] = []
  for (const f of walk(join(ROOT, 'server'))) {
    if (rel(f) === 'server/http/registry.ts') continue
    const src = readFileSync(f, 'utf8')
    // Typed declarations: `export const x: Registry<…> =` / `: PublicRegistry =`.
    for (const m of src.matchAll(/export const (\w+)\s*:\s*(?:Registry<[^=]+>|PublicRegistry)\s*=/g))
      found.push(`${rel(f)}#${m[1]}`)
    // Object literals closed by `} satisfies Registry<…>` / `} satisfies PublicRegistry`.
    const starts = [...src.matchAll(/^export const (\w+) = \{$/gm)].map((m) => ({ name: m[1], at: m.index }))
    for (const end of src.matchAll(/^\} satisfies (?:Registry<[^>]+>|PublicRegistry)$/gm)) {
      const owner = starts.filter((s) => s.at < end.index).at(-1)
      if (owner) found.push(`${rel(f)}#${owner.name}`)
    }
  }
  return [...new Set(found)].sort()
}

describe('permission catalogue — registries', () => {
  it('lists every registry declared in server/**', () => {
    const listed = REGISTRIES.map((r) => `${r.file}#${r.name}`).sort()
    expect(declaredRegistries()).toEqual(listed)
  })

  it('every registry entry names catalogue permissions only, with the right kind of rule', async () => {
    const problems: string[] = []
    let entries = 0
    for (const r of REGISTRIES) {
      const reg = await r.load()
      expect(reg, `${r.file}#${r.name} not exported`).toBeTypeOf('object')
      for (const [name, entry] of Object.entries(reg)) {
        entries++
        const where = `${r.name}.${name}`
        const rule = entry.permission
        if (rule === 'public') {
          if (r.kind !== 'public') problems.push(`${where}: 'public' outside a public registry`)
          continue
        }
        if (r.kind === 'public') {
          problems.push(`${where}: a public registry holds only 'public' entries`)
          continue
        }
        if (rule === 'member') {
          if (r.kind === 'operator') problems.push(`${where}: 'member' in an operator registry`)
          continue
        }
        const keys = requiredOf(rule)
        if (keys.length === 0) problems.push(`${where}: empty rule`)
        for (const k of keys) {
          if (!KNOWN.has(k)) problems.push(`${where}: unknown permission '${k}'`)
          // Tenant registries never require a platform permission, and vice versa for operator ones.
          if (r.kind === 'session' && PLATFORM_PERMISSIONS.includes(k))
            problems.push(`${where}: platform permission '${k}' in a tenant registry`)
          if (r.kind === 'operator' && TENANT_PERMISSIONS.includes(k))
            problems.push(`${where}: tenant permission '${k}' in an operator registry`)
        }
      }
    }
    expect(entries).toBeGreaterThan(100)
    expect(problems).toEqual([])
  })
})

describe('permission catalogue — route modules', () => {
  const routeFiles = walk(join(ROOT, 'api')).filter(
    (f) =>
      !rel(f)
        .split('/')
        .some((seg) => seg.startsWith('_')),
  )

  it('every endpoint permission of every route is a catalogue permission', async () => {
    const problems: string[] = []
    let endpoints = 0
    for (const f of routeFiles) {
      const mod = (await import(f)) as {
        default?: { meta?: { endpoints: Array<{ method: string; permissions: readonly string[] }> } }
      }
      const meta = mod.default?.meta
      if (!meta) continue // SCIM documents keep their own responder (server-route-contract.test.ts EXCEPTIONS)
      for (const e of meta.endpoints) {
        endpoints++
        for (const p of e.permissions)
          if (!KNOWN.has(p)) problems.push(`${e.method} ${rel(f)}: unknown permission '${p}'`)
      }
    }
    expect(endpoints).toBeGreaterThan(80)
    expect(problems).toEqual([])
  })
})
