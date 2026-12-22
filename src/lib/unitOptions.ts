import type { OrgEntity } from './api/org'

export interface UnitOption {
  value: string
  label: string
}

/** Ideographic space: one indent step that lines up in CJK and Latin text alike. */
const INDENT = '\u3000'

/**
 * Select options for the organisation's units in tree order (group → tier-2
 * unit → site), each name indented by its depth. Units whose parent is not
 * in the list are treated as roots so nothing silently disappears.
 */
export function unitOptions(entities: readonly OrgEntity[]): UnitOption[] {
  const ids = new Set(entities.map((e) => e.id))
  const children = new Map<string | null, OrgEntity[]>()
  for (const e of entities) {
    const parent = e.parentId && ids.has(e.parentId) ? e.parentId : null
    const list = children.get(parent) ?? []
    list.push(e)
    children.set(parent, list)
  }
  const out: UnitOption[] = []
  const seen = new Set<string>()
  const walk = (parent: string | null, depth: number) => {
    for (const e of children.get(parent) ?? []) {
      if (seen.has(e.id)) continue
      seen.add(e.id)
      out.push({ value: e.id, label: `${INDENT.repeat(depth)}${e.name}` })
      walk(e.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}
