/**
 * Shared helpers promoted out of single features: waiting age, role display
 * rules, the shortcut guard, the assignment cache patch, the shared query
 * keys and the stacked-by-scope chart preset.
 */
import { renderHook } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import i18n from '../../i18n'
import { AGE_DANGER_HOURS, AGE_WARNING_HOURS, ageTone, agePhrase, waitingPhrase } from '../../lib/waitingAge'
import { ROLE_ORDER, dataScopeOf, roleDisplayName, roleOrder } from '../../lib/roles'
import { isShortcutBlocked } from '../../lib/keyboard'
import { patchAssignmentCaches, queryKeys } from '../../lib/queries'
import type { QuestionAssignment } from '../../lib/api/assignments'
import { SCOPE_KEYS, useScopeStack } from '../../components/shared/scopeStack'

describe('waiting age', () => {
  it('is calm under two days, a warning to a week, danger after', () => {
    expect(ageTone(null)).toBe('neutral')
    expect(ageTone(AGE_WARNING_HOURS - 1)).toBe('neutral')
    expect(ageTone(AGE_WARNING_HOURS)).toBe('warning')
    expect(ageTone(AGE_DANGER_HOURS)).toBe('warning')
    expect(ageTone(AGE_DANGER_HOURS + 1)).toBe('danger')
  })

  it('words hours under two days and whole days after', () => {
    expect(agePhrase(i18n.t, 0)).toBe('1 hour')
    expect(agePhrase(i18n.t, 5)).toBe('5 hours')
    expect(agePhrase(i18n.t, 72)).toBe('3 days')
    expect(agePhrase(i18n.t, null)).toBe('')
    expect(waitingPhrase(i18n.t, 200)).toBe('Waiting 8 days')
  })

  it('has Chinese copy', async () => {
    await i18n.changeLanguage('zh')
    try {
      expect(waitingPhrase(i18n.t, 5)).toBe('已等待 5 小时')
    } finally {
      await i18n.changeLanguage('en')
    }
  })
})

describe('role display rules', () => {
  it('orders system roles and puts custom roles last', () => {
    expect(roleOrder('platform_admin')).toBe(0)
    expect(roleOrder('viewer')).toBe(ROLE_ORDER.length - 1)
    expect(roleOrder('my_custom_role')).toBe(ROLE_ORDER.length)
  })

  it('scopes system roles from the catalogue; custom roles see their unit', () => {
    expect(dataScopeOf('platform_admin')).toBe('org')
    expect(dataScopeOf('data_contributor')).toBe('entity')
    expect(dataScopeOf('my_custom_role')).toBe('entity')
    expect(dataScopeOf(undefined)).toBe('entity')
  })

  it('names system roles from the catalogue (zh too) and keeps custom names', () => {
    expect(roleDisplayName({ slug: 'platform_admin', name: 'whatever' }, false)).not.toBe('whatever')
    expect(roleDisplayName({ slug: 'platform_admin', name: 'whatever' }, true)).toMatch(/[\u4e00-\u9fff]/)
    expect(roleDisplayName({ slug: 'esg_intern', name: 'ESG intern' }, true)).toBe('ESG intern')
  })
})

describe('isShortcutBlocked', () => {
  const key = (target: EventTarget, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true, ...init })
    Object.defineProperty(e, 'target', { value: target })
    return e
  }

  it('lets plain keys on the page through', () => {
    expect(isShortcutBlocked(key(document.body))).toBe(false)
  })

  it('blocks modifiers, fields and widgets that own their keys', () => {
    const input = document.createElement('input')
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const inDialog = document.createElement('button')
    dialog.appendChild(inDialog)
    document.body.append(input, dialog)
    expect(isShortcutBlocked(key(document.body, { metaKey: true }))).toBe(true)
    expect(isShortcutBlocked(key(input))).toBe(true)
    expect(isShortcutBlocked(key(inDialog))).toBe(true)
    input.remove()
    dialog.remove()
  })
})

describe('patchAssignmentCaches', () => {
  it('writes one change into both cached assignment lists', () => {
    const qc = new QueryClient()
    const row = (id: string, status: QuestionAssignment['status']) => ({ id, status }) as QuestionAssignment
    qc.setQueryData(queryKeys.assignments.list(), [row('a', 'not_started'), row('b', 'in_progress')])
    qc.setQueryData(queryKeys.assignments.mine(), [row('a', 'not_started')])
    patchAssignmentCaches(qc, 'a', { status: 'submitted' })
    expect(qc.getQueryData<QuestionAssignment[]>(queryKeys.assignments.list())?.map((r) => r.status)).toEqual([
      'submitted',
      'in_progress',
    ])
    expect(qc.getQueryData<QuestionAssignment[]>(queryKeys.assignments.mine())?.[0].status).toBe('submitted')
  })

  it('leaves an empty cache empty', () => {
    const qc = new QueryClient()
    patchAssignmentCaches(qc, 'a', { status: 'submitted' })
    expect(qc.getQueryData(queryKeys.assignments.list())).toBeUndefined()
  })
})

describe('shared query keys', () => {
  it('nest every list under its domain so one invalidation covers it', () => {
    expect(queryKeys.users.list().slice(0, 1)).toEqual([...queryKeys.users.all])
    expect(queryKeys.roles.list().slice(0, 1)).toEqual([...queryKeys.roles.all])
    expect(queryKeys.invitations.list().slice(0, 1)).toEqual([...queryKeys.invitations.all])
    expect(queryKeys.setup.checklist().slice(0, 1)).toEqual([...queryKeys.setup.all])
    expect(queryKeys.assurance.list('p1').slice(0, 1)).toEqual([...queryKeys.assurance.all])
  })
})

describe('useScopeStack', () => {
  it('gives one series per scope with a matching legend and one stack id', () => {
    const { result } = renderHook(() => useScopeStack('financed'))
    expect(result.current.series.map((s) => s.key)).toEqual([...SCOPE_KEYS])
    expect(result.current.series.map((s) => s.label)).toEqual(['Scope 1', 'Scope 2', 'Scope 3'])
    expect(result.current.legend.map((l) => l.color)).toEqual(result.current.series.map((s) => s.color))
    expect(result.current.segment.stackId).toBe('financed')
  })
})
