import { describe, expect, it } from 'vitest'
import type { OrgEntity } from '../../lib/api/org'
import { unitOptions } from '../../lib/unitOptions'

const ent = (id: string, name: string, parentId: string | null): OrgEntity => ({ id, name, parentId }) as OrgEntity

describe('unitOptions', () => {
  it('lists units depth-first in tree order, indented by depth', () => {
    const opts = unitOptions([
      ent('site-b', 'Site B', 'bu'),
      ent('group', 'Group', null),
      ent('bu', 'Business unit', 'group'),
      ent('site-a', 'Site A', 'bu'),
      ent('other', 'Other unit', 'group'),
    ])
    expect(opts).toEqual([
      { value: 'group', label: 'Group' },
      { value: 'bu', label: '\u3000Business unit' },
      { value: 'site-b', label: '\u3000\u3000Site B' },
      { value: 'site-a', label: '\u3000\u3000Site A' },
      { value: 'other', label: '\u3000Other unit' },
    ])
  })

  it('keeps units whose parent is missing, as roots', () => {
    expect(unitOptions([ent('orphan', 'Orphan', 'gone')])).toEqual([{ value: 'orphan', label: 'Orphan' }])
  })

  it('returns nothing for no units', () => {
    expect(unitOptions([])).toEqual([])
  })
})
