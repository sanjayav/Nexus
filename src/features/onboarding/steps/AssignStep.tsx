import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Search, UserCheck } from 'lucide-react'
import { Button, EmptyState, Input, StateBoundary, SkeletonLines, notify } from '../../../ui'
import {
  invitations as invitationsApi, setupChecklist, users as usersApi, type SetupQuestion,
} from '../../../lib/api'
import { orgStore, type OrgEntity, type QuestionAssignment } from '../../../lib/orgStore'
import { getFramework } from '../../../lib/frameworks'
import { frameworkName } from '../../../components/FrameworkBadge'
import { inputClass } from '../../../ui/tableMotion'
import StepFrame from '../components/StepFrame'
import type { StepProps } from './types'

interface Person { email: string; name: string; pending: boolean }
interface Topic { key: string; label: string; codes: string[]; items: number }

/**
 * Step 6 — 分配职责: pick topics of a framework, the reporting unit and the
 * contributor, with a due date (defaults to the period's submission deadline).
 * Pending invitees can be assigned before they accept. Uses the same
 * /api/org bulk-add-assignments as the assignment manager, which handles
 * per-item edits, reviewers and approvers.
 */
export default function AssignStep({ state, index, total, onBack, goTo, refresh }: StepProps) {
  const { t, i18n } = useTranslation()
  const zh = !!i18n.language?.startsWith('zh')
  const step = state.steps.find(s => s.key === 'assign')
  const frameworks = state.enabledFrameworks
  const [fw, setFw] = useState(frameworks[0] ?? '')
  const [questions, setQuestions] = useState<SetupQuestion[] | null>(null)
  const [ctx, setCtx] = useState<{ entities: OrgEntity[]; people: Person[]; assignments: QuestionAssignment[] } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [unit, setUnit] = useState('')
  const [person, setPerson] = useState('')
  const period = state.periods.find(p => p.frameworkId === fw && p.year === state.year) ?? state.periods.find(p => p.year === state.year)
  const [due, setDue] = useState(period?.submissionDeadline ?? '')
  const [saving, setSaving] = useState(false)

  const loadCtx = useCallback(async () => {
    setError(null)
    try {
      const [entities, members, invites, assignments] = await Promise.all([
        orgStore.listEntities(), usersApi.list(), invitationsApi.list(), orgStore.listAssignments(),
      ])
      const people: Person[] = [
        ...members.filter(u => u.is_active).map(u => ({ email: u.email, name: u.name, pending: false })),
        ...invites.filter(i => i.status === 'pending' && i.kind === 'member').map(i => ({ email: i.email, name: i.name ?? i.email, pending: true })),
      ]
      setCtx({ entities, people, assignments })
    } catch (e) { setError(e) }
  }, [])
  useEffect(() => { void loadCtx() }, [loadCtx])
  useEffect(() => {
    if (!fw) return
    let alive = true
    setQuestions(null)
    setPicked(new Set())
    setupChecklist.questions(fw).then(q => { if (alive) setQuestions(q) }).catch(e => { if (alive) setError(e) })
    return () => { alive = false }
  }, [fw])

  const topics: Topic[] = useMemo(() => {
    const m = new Map<string, Topic>()
    for (const q of questions ?? []) {
      const key = q.subsection || q.section
      const label = (zh && q.subsection_zh) || key
      const tp = m.get(key) ?? { key, label, codes: [], items: 0 }
      if (!tp.codes.includes(q.gri_code)) tp.codes.push(q.gri_code)
      tp.items += 1
      m.set(key, tp)
    }
    return [...m.values()]
  }, [questions, zh])
  const shown = topics.filter(tp => !query.trim() || tp.label.toLowerCase().includes(query.trim().toLowerCase()) || tp.key.toLowerCase().includes(query.trim().toLowerCase()))
  const pickedTopics = topics.filter(tp => picked.has(tp.key))
  const pickedItems = pickedTopics.reduce((n, tp) => n + tp.items, 0)
  const who = ctx?.people.find(p => p.email === person)

  const entityOptions = useMemo(() => {
    const ents = ctx?.entities ?? []
    const out: Array<{ value: string; label: string }> = []
    const walk = (parent: string | null, depth: number) => {
      for (const e of ents.filter(x => x.parentId === parent)) { out.push({ value: e.id, label: `${'　'.repeat(depth)}${e.name}` }); walk(e.id, depth + 1) }
    }
    walk(null, 0)
    return out
  }, [ctx])

  const blocked = !fw ? t('setup.assign.noFramework')
    : (ctx && ctx.people.length === 0) ? t('setup.assign.noPeople') : null
  const formReady = pickedTopics.length > 0 && unit && who && due

  async function assign() {
    if (!formReady || !who) return
    setSaving(true)
    try {
      const r = await orgStore.bulkAssign({
        framework_id: fw, entity_id: unit, filter: { gri_codes: pickedTopics.flatMap(tp => tp.codes) },
        assignee_email: who.email, assignee_name: who.name, due_date: due,
      })
      notify.success(t('setup.assign.assigned', { count: r.totalCreated, name: who.name }))
      setPicked(new Set())
      await loadCtx()
      await refresh()
    } catch {
      notify.error(t('setup.errors.save'))
    } finally {
      setSaving(false)
    }
  }

  const byPerson = useMemo(() => {
    const m = new Map<string, { name: string; email: string; unit: string; n: number; noDue: number }>()
    const entName = new Map((ctx?.entities ?? []).map(e => [e.id, e.name]))
    for (const a of ctx?.assignments ?? []) {
      const k = `${a.assigneeEmail}|${a.entityId}`
      const row = m.get(k) ?? { name: a.assigneeName, email: a.assigneeEmail, unit: entName.get(a.entityId) ?? '', n: 0, noDue: 0 }
      row.n += 1
      if (!a.due_date) row.noDue += 1
      m.set(k, row)
    }
    return [...m.values()].sort((x, y) => y.n - x.n)
  }, [ctx])

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.assign.title')}
      description={t('setup.steps.assign.description')}
      onBack={onBack}
      blockedReason={blocked ?? (step?.done ? null : step?.missing.includes('incomplete') ? t('setup.missing.assign.incomplete') : t('setup.missing.assign.none'))}
      primary={{ label: t('setup.actions.next'), onClick: () => goTo('kickoff'), disabled: !step?.done, testId: 'setup-assign-next' }}
      aside={<span className="text-caption text-[var(--text-tertiary)]">{t('setup.assign.summary', { total: step?.counts?.total ?? 0, incomplete: step?.counts?.incomplete ?? 0 })}</span>}
    >
      <StateBoundary loading={!ctx && !error} error={error} onRetry={() => void loadCtx()} skeleton={<SkeletonLines lines={6} />}>
        {() => !fw ? (
          <EmptyState title={t('setup.assign.noFramework')} cta={{ label: t('setup.steps.period.title'), onClick: () => goTo('period') }} framed />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0">
              <div className="grid grid-cols-1 gap-2">
                <label className="sr-only" htmlFor="assign-fw">{t('setup.assign.framework')}</label>
                <select id="assign-fw" className={`${inputClass} w-full min-w-0 truncate`} value={fw} onChange={e => setFw(e.target.value)}>
                  {frameworks.map(id => { const f = getFramework(id); return <option key={id} value={id}>{f ? frameworkName(f, i18n.language) : id}</option> })}
                </select>
                <label className="relative">
                  <span className="sr-only">{t('setup.assign.searchTopics')}</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
                  <input type="search" className={`${inputClass} pl-9`} placeholder={t('setup.assign.searchTopics')} value={query} onChange={e => setQuery(e.target.value)} />
                </label>
              </div>
              <fieldset className="mt-3">
                <legend className="sr-only">{t('setup.assign.topics')}</legend>
                {questions === null ? <SkeletonLines lines={6} /> : (
                  <ul className="max-h-[360px] divide-y divide-[var(--border-subtle)] overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
                    {shown.map(tp => (
                      <li key={tp.key}>
                        <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-[var(--bg-hover)]">
                          <input type="checkbox" className="accent-[var(--color-brand)]" checked={picked.has(tp.key)} onChange={() => setPicked(s => { const n = new Set(s); if (n.has(tp.key)) n.delete(tp.key); else n.add(tp.key); return n })} />
                          <span className="min-w-0 flex-1 truncate text-small text-[var(--text-primary)]">{tp.label}</span>
                          <span className="text-caption tabular-nums text-[var(--text-tertiary)]">{t('setup.assign.items', { count: tp.items })}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="assign-unit" className="mb-1.5 block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]">{t('setup.assign.unit')}</label>
                <select id="assign-unit" className={inputClass} value={unit} onChange={e => setUnit(e.target.value)}>
                  <option value="" disabled>{t('setup.assign.chooseUnit')}</option>
                  {entityOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="assign-person" className="mb-1.5 block text-[length:var(--text-sm)] font-medium text-[var(--text-primary)]">{t('setup.assign.contributor')}</label>
                <select id="assign-person" className={inputClass} value={person} onChange={e => setPerson(e.target.value)}>
                  <option value="" disabled>{t('setup.assign.choosePerson')}</option>
                  {(ctx?.people ?? []).map(p => <option key={p.email} value={p.email}>{p.pending ? t('setup.assign.pendingPerson', { name: p.name }) : p.name}</option>)}
                </select>
              </div>
              <Input label={t('setup.assign.due')} type="date" value={due} onChange={e => setDue(e.target.value)} />
              <Button className="w-full" onClick={() => void assign()} loading={saving} disabled={!formReady} icon={<UserCheck className="h-4 w-4" aria-hidden />} data-testid="setup-assign">
                {t('setup.assign.assign', { count: pickedItems })}
              </Button>
              <p className="text-caption text-[var(--text-tertiary)]">
                {t('setup.assign.advanced')} <Link to="/admin/assignments" className="font-medium text-[var(--text-link)] hover:underline">{t('setup.assign.advancedLink')}</Link>
              </p>
            </div>
            {byPerson.length > 0 && (
              <section className="lg:col-span-2" aria-labelledby="assign-current">
                <h3 id="assign-current" className="mb-2 text-small font-semibold text-[var(--text-primary)]">{t('setup.assign.current')}</h3>
                <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-lg)] border border-[var(--border-subtle)]">
                  {byPerson.map(r => (
                    <li key={`${r.email}|${r.unit}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-small">
                      <span className="font-medium text-[var(--text-primary)]">{r.name}</span>
                      <span className="text-[var(--text-tertiary)]">{r.unit}</span>
                      <span className="flex-1" />
                      <span className="tabular-nums text-[var(--text-secondary)]">{t('setup.assign.items', { count: r.n })}</span>
                      {r.noDue > 0 && <span className="text-caption text-[var(--status-warning)]">{t('setup.assign.noDue', { count: r.noDue })}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </StateBoundary>
    </StepFrame>
  )
}
