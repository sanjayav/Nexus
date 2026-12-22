/**
 * Shared checks for action / view registries (server/http/registry.ts).
 * Each area's contract test (registry-contract.<area>.test.ts) lists its
 * registries in a RegistryUnderTest[] and runs registryProblems() on each.
 *
 * An entry must have
 *   - a zod schema that pins its own name (`action: z.literal(name)` /
 *     `view: z.literal(name)`), so a body cannot be replayed into another entry;
 *   - a permission rule made of known permission keys, `'member'`, or
 *     `'public'` — and `'public'` only in a registry declared public, whose
 *     names the area test lists explicitly (a reviewed list).
 */
import { registryMeta, requiredOf, type Registry } from '../../../server/http/registry'
import { PERMISSIONS, PLATFORM_PERMISSIONS } from '../../../shared/access'

export interface RegistryUnderTest {
  /** Label in failure messages, e.g. 'orgActions'. */
  label: string
  registry: Registry<never>
  /** The discriminating field: 'action' (POST bodies) or 'view' (GET queries). */
  key: 'action' | 'view'
  /** True for a registry dispatched without a session. */
  isPublic: boolean
}

const KNOWN = new Set<string>([...PERMISSIONS, ...PLATFORM_PERMISSIONS])

/** Every contract violation of one registry, as readable strings (empty = clean). */
export function registryProblems(r: RegistryUnderTest): string[] {
  const out: string[] = []
  for (const { name, permission, hasSchema } of registryMeta(r.registry)) {
    const where = `${r.label}.${name}`
    if (!hasSchema) {
      out.push(`${where}: no zod schema`)
      continue
    }
    if (permission === 'public') {
      if (!r.isPublic) out.push(`${where}: 'public' entry in a session registry`)
    } else if (r.isPublic) {
      out.push(`${where}: a public registry may only hold 'public' entries`)
    } else if (permission !== 'member') {
      const keys = requiredOf(permission)
      if (keys.length === 0) out.push(`${where}: empty permission rule`)
      for (const k of keys) if (!KNOWN.has(k)) out.push(`${where}: unknown permission '${k}'`)
    }
    const wrong = r.registry[name].schema.safeParse({ [r.key]: `${name}__other` })
    const pinned = !wrong.success && wrong.error.issues.some((i) => i.path.length === 1 && i.path[0] === r.key)
    if (!pinned) out.push(`${where}: schema does not pin ${r.key}: z.literal('${name}')`)
  }
  return out
}

/** Names of the 'public' entries across registries (compare with the area's reviewed list). */
export function publicEntries(rs: readonly RegistryUnderTest[]): string[] {
  return rs
    .flatMap((r) =>
      registryMeta(r.registry)
        .filter((e) => e.permission === 'public')
        .map((e) => `${r.label}.${e.name}`),
    )
    .sort()
}
