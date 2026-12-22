import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Search, UserCheck } from 'lucide-react'
import { Button, EmptyState, Input, Select, StateBoundary, SkeletonLines, notify } from '../../../ui'
import { useAssignments, useEntities, useInvitations, useUsers } from '../../../lib/queries'
import { getFramework } from '../../../lib/frameworks'
import { unitOptions } from '../../../lib/unitOptions'
import { frameworkName } from '../../../lib/frameworks'
import StepFrame from '../../../components/StepFrame'
import { useBulkAssign, useSetupQuestions } from '../queries'
import { AssignedSoFar, TopicList, type AssignedRow, type Topic } from './AssignParts'
import type { StepProps } from './types'

interface Person {
  email: string
  name: string
  pending: boolean
}

/**
 * Step 6 — 分配职责: pick topics of a framework, the reporting unit and the
 * contributor, with a due date (defaults to the period's submission deadline).
 * Pending invitees can be assigned before they accept. Uses the same
 * /api/org bulk-add-assignments as the assignment manager, which handles
 * per-item edits, reviewers and approvers.
 */
export default function AssignStep({ state, index, total, onBack, goTo }: StepProps) {
  const { t, i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const step = state.steps.find((s) => s.key === 'assign')
  const frameworks = state.enabledFrameworks
  const [fw, setFw] = useState(frameworks[0] ?? '')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [unit, setUnit] = useState('')
  const [person, setPerson] = useState('')
  const period =
    state.periods.find((p) => p.frameworkId === fw && p.year === state.year) ??
    state.periods.find((p) => p.year === state.year)
  const [due, setDue] = useState(period?.submissionDeadline ?? '')

  const questions = useSetupQuestions(fw)
  const entities = useEntities()
  const users = useUsers()
  const invites = useInvitations()
  const assignments = useAssignments()
  const assign$ = useBulkAssign()
  const ctx = [entities, users, invites, assignments]

  const people: Person[] = useMemo(
    () => [
      ...(users.data ?? []).filter((u) => u.is_active).map((u) => ({ email: u.email, name: u.name, pending: false })),
      ...(invites.data ?? [])
        .filter((i) => i.status === 'pending' && i.kind === 'member')
        .map((i) => ({ email: i.email, name: i.name ?? i.email, pending: true })),
    ],
    [users.data, invites.data],
  )

  const topics: Topic[] = useMemo(() => {
    const m = new Map<string, Topic>()
    for (const q of questions.data ?? []) {
      const key = q.subsection || q.section
      const label = (zh && q.subsection_zh) || key
      const tp = m.get(key) ?? { key, label, codes: [], items: 0 }
      if (!tp.codes.includes(q.gri_code)) tp.codes.push(q.gri_code)
      tp.items += 1
      m.set(key, tp)
    }
    return [...m.values()]
  }, [questions.data, zh])
  const needle = query.trim().toLowerCase()
  const shown = needle
    ? topics.filter((tp) => tp.label.toLowerCase().includes(needle) || tp.key.toLowerCase().includes(needle))
    : topics
  const pickedTopics = topics.filter((tp) => picked.has(tp.key))
  const pickedItems = pickedTopics.reduce((n, tp) => n + tp.items, 0)
  const who = people.find((p) => p.email === person)

  const entityOptions = useMemo(() => unitOptions(entities.data ?? []), [entities.data])

  const byPerson: AssignedRow[] = useMemo(() => {
    const m = new Map<string, AssignedRow>()
    const entName = new Map((entities.data ?? []).map((e) => [e.id, e.name]))
    for (const a of assignments.data ?? []) {
      const k = `${a.assigneeEmail}|${a.entityId}`
      const row = m.get(k) ?? {
        name: a.assigneeName,
        email: a.assigneeEmail,
        unit: entName.get(a.entityId) ?? '',
        n: 0,
        noDue: 0,
      }
      row.n += 1
      if (!a.due_date) row.noDue += 1
      m.set(k, row)
    }
    return [...m.values()].sort((x, y) => y.n - x.n)
  }, [assignments.data, entities.data])

  const togglePick = (key: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })
  const changeFramework = (id: string) => {
    setFw(id)
    setPicked(new Set())
  }
  const blocked = !fw
    ? t('setup.assign.noFramework')
    : users.isSuccess && invites.isSuccess && people.length === 0
      ? t('setup.assign.noPeople')
      : null
  const formReady = pickedTopics.length > 0 && Boolean(unit) && Boolean(who) && Boolean(due)

  async function assign() {
    if (!formReady || !who) return
    try {
      const r = await assign$.mutateAsync({
        framework_id: fw,
        entity_id: unit,
        filter: { gri_codes: pickedTopics.flatMap((tp) => tp.codes) },
        assignee_email: who.email,
        assignee_name: who.name,
        due_date: due,
      })
      notify.success(t('setup.assign.assigned', { count: r.totalCreated, name: who.name }))
      setPicked(new Set())
    } catch {
      notify.error(t('setup.errors.save'))
    }
  }

  return (
    <StepFrame
      index={index}
      total={total}
      title={t('setup.steps.assign.title')}
      description={t('setup.steps.assign.description')}
      onBack={onBack}
      blockedReason={
        blocked ??
        (step?.done
          ? null
          : step?.missing.includes('incomplete')
            ? t('setup.missing.assign.incomplete')
            : t('setup.missing.assign.none'))
      }
      primary={{
        label: t('setup.actions.next'),
        onClick: () => goTo('kickoff'),
        disabled: !step?.done,
        testId: 'setup-assign-next',
      }}
      aside={
        <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
          {t('setup.assign.summary', { total: step?.counts?.total ?? 0, incomplete: step?.counts?.incomplete ?? 0 })}
        </span>
      }
    >
      <StateBoundary
        loading={ctx.some((q) => q.isPending)}
        error={ctx.find((q) => q.error)?.error ?? questions.error}
        onRetry={() => {
          ctx.forEach((q) => void q.refetch())
          void questions.refetch()
        }}
        skeleton={<SkeletonLines lines={6} />}
      >
        {() =>
          !fw ? (
            <EmptyState
              title={t('setup.assign.noFramework')}
              cta={{ label: t('setup.steps.period.title'), onClick: () => goTo('period') }}
              framed
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="min-w-0 space-y-3">
                <Select
                  id="assign-fw"
                  aria-label={t('setup.assign.framework')}
                  value={fw}
                  onChange={(e) => changeFramework(e.target.value)}
                  options={frameworks.map((id) => {
                    const f = getFramework(id)
                    return { value: id, label: f ? frameworkName(f, i18n.language) : id }
                  })}
                />
                <Input
                  type="search"
                  aria-label={t('setup.assign.searchTopics')}
                  placeholder={t('setup.assign.searchTopics')}
                  icon={<Search className="h-4 w-4" aria-hidden />}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <TopicList topics={shown} picked={picked} onToggle={togglePick} loading={questions.isPending} />
              </div>
              <div className="space-y-4">
                <Select
                  id="assign-unit"
                  label={t('setup.assign.unit')}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder={t('setup.assign.chooseUnit')}
                  options={entityOptions}
                />
                <Select
                  id="assign-person"
                  label={t('setup.assign.contributor')}
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                  placeholder={t('setup.assign.choosePerson')}
                  options={people.map((p) => ({
                    value: p.email,
                    label: p.pending ? t('setup.assign.pendingPerson', { name: p.name }) : p.name,
                  }))}
                />
                <Input label={t('setup.assign.due')} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
                <Button
                  className="w-full"
                  onClick={() => void assign()}
                  loading={assign$.isPending}
                  disabled={!formReady}
                  icon={<UserCheck className="h-4 w-4" aria-hidden />}
                  data-testid="setup-assign"
                >
                  {t('setup.assign.assign', { count: pickedItems })}
                </Button>
                <p className="text-caption text-[var(--text-tertiary)]">
                  {t('setup.assign.advanced')}{' '}
                  <Link to="/admin/assignments" className="font-medium text-[var(--text-link)] hover:underline">
                    {t('setup.assign.advancedLink')}
                  </Link>
                </p>
              </div>
              <AssignedSoFar rows={byPerson} />
            </div>
          )
        }
      </StateBoundary>
    </StepFrame>
  )
}
