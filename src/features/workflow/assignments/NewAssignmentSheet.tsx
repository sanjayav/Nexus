import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Calculator, Check, FileText, PencilLine } from 'lucide-react'
import { findCalculator } from '../../../calculators/registry'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import type { EntryMode, ResponseType } from '../../../lib/api/assignments'
import { orgApi, type OrgEntity, type OrgMember } from '../../../lib/api/org'
import { errorMessage } from '../../../lib/http/client'
import { useAuth } from '../../../lib/session'
import { Button, ChoiceCard, controlClass, Field, notify, RailStep, Select, SideSheet, StepProgress } from '../../../ui'
import RaciFields, { type RaciValue } from '../components/RaciFields'
import { EMPTY_RACI, isAssignableEntity, isCollectingEntity } from './model'
import { AssigneePicker, QuestionPicker } from './pickers'
import { useCreateAssignment } from './queries'

const MODES: EntryMode[] = ['Manual', 'Calculator']
const MODE_ICON = { Manual: PencilLine, Calculator } as const

/** Route one disclosure to one person, step by step. */
export default function NewAssignmentSheet({
  open,
  onClose,
  frameworkId,
  frameworkCode,
  entities,
  members,
  questions,
  questionsLoading,
  departments,
}: {
  open: boolean
  onClose: () => void
  frameworkId: string
  frameworkCode: string
  entities: OrgEntity[]
  members: OrgMember[]
  questions: NexusQuestionnaireItem[] | null
  questionsLoading: boolean
  departments: string[]
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const create = useCreateAssignment()
  const [question, setQuestion] = useState<NexusQuestionnaireItem | null>(null)
  const [entityId, setEntityId] = useState('')
  const [memberId, setMemberId] = useState('')
  const [modes, setModes] = useState<EntryMode[]>(['Manual'])
  const [responseType, setResponseType] = useState<ResponseType>('numeric')
  const [due, setDue] = useState('')
  const [raci, setRaci] = useState<RaciValue>(EMPTY_RACI)

  const firstPlant = entities.find(isCollectingEntity)?.id ?? ''
  // Every opening starts from a clean form, preselecting the first plant.
  useEffect(() => {
    if (!open) return
    setQuestion(null)
    setEntityId(firstPlant)
    setMemberId('')
    setModes(['Manual'])
    setResponseType('numeric')
    setDue('')
    setRaci(EMPTY_RACI)
  }, [open, firstPlant])

  const entityOptions = useMemo(
    () =>
      entities.filter(isAssignableEntity).map((e) => {
        const path = orgApi
          .pathOf(entities, e.id)
          .slice(0, -1)
          .map((p) => p.name)
          .join(' › ')
        return { value: e.id, label: path ? `${path} › ${e.name}` : e.name }
      }),
    [entities],
  )

  const member = members.find((m) => m.id === memberId)
  const hasCalc = question ? Boolean(findCalculator(question)) : false
  const narrative = responseType === 'narrative'
  const canSave = Boolean(question && entityId && member && modes.length > 0)

  const pickQuestion = (q: NexusQuestionnaireItem | null) => {
    setQuestion(q)
    setModes(q && findCalculator(q) ? ['Manual', 'Calculator'] : ['Manual'])
  }
  const toggleMode = (m: EntryMode) =>
    setModes((prev) => {
      if (!prev.includes(m)) return [...prev, m]
      const next = prev.filter((x) => x !== m)
      return next.length === 0 ? prev : next // always keep one
    })

  const save = async () => {
    if (!question || !member || !entityId) return
    try {
      const created = await create.mutateAsync({
        framework_id: frameworkId,
        questionId: question.id,
        gri_code: question.gri_code,
        line_item: question.line_item,
        entityId,
        assigneeId: member.userId,
        assigneeName: member.name,
        assigneeEmail: member.email,
        entry_modes: narrative ? ['Manual'] : modes,
        // Empty → the server uses the period's data cut-off.
        ...(due ? { due_date: due } : {}),
        assigned_by: user?.email ?? '',
        unit: question.unit,
        response_type: responseType,
        reviewerId: raci.reviewerId,
        approverId: raci.approverId,
        owningDepartment: raci.department.trim() || null,
      })
      notify.success(t('assignments.toast.created', { code: created.gri_code, name: member.name }))
      onClose()
    } catch (e) {
      notify.error(t('assignments.errors.createTitle'), { description: errorMessage(e) })
    }
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      busy={create.isPending}
      width={560}
      title={t('assignments.newAssignment')}
      description={t('assignments.drawer.subtitle', { framework: frameworkCode })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => void save()}
            disabled={!canSave}
            loading={create.isPending}
            icon={<Check className="h-4 w-4" />}
          >
            {t('assignments.empty.create')}
          </Button>
        </>
      }
    >
      <StepProgress
        steps={[
          !!question,
          !!question,
          !!entityId,
          !!member,
          modes.length > 0,
          !!due,
          !!raci.reviewerId || !!raci.approverId,
        ]}
      />
      <RailStep num={1} title={t('assignments.drawer.step1')} done={!!question}>
        <QuestionPicker questions={questions} loading={questionsLoading} selected={question} onSelect={pickQuestion} />
      </RailStep>
      <RailStep num={2} title={t('assignments.drawer.step2')} disabled={!question} done={!!question}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('assignments.drawer.step2')}>
          <ChoiceCard
            role="radio"
            checked={responseType === 'numeric'}
            onClick={() => setResponseType('numeric')}
            icon={<Calculator />}
            label={t('assignments.drawer.numeric')}
            hint={t('assignments.drawer.numericDesc')}
          />
          <ChoiceCard
            role="radio"
            checked={narrative}
            onClick={() => setResponseType('narrative')}
            icon={<FileText />}
            label={t('assignments.drawer.narrative')}
            hint={t('assignments.drawer.narrativeDesc')}
          />
        </div>
      </RailStep>
      <RailStep num={3} title={t('assignments.drawer.step3')} disabled={!question} done={!!entityId}>
        <Select
          value={entityId}
          onChange={(e) => {
            setEntityId(e.target.value)
            setMemberId('')
          }}
          disabled={!question}
          aria-label={t('assignments.drawer.step3')}
          options={[{ value: '', label: t('assignments.drawer.selectEntity') }, ...entityOptions]}
        />
      </RailStep>
      <RailStep num={4} title={t('assignments.drawer.step4')} disabled={!entityId} done={!!member}>
        {entityId ? (
          <AssigneePicker
            entityId={entityId}
            members={members}
            entities={entities}
            value={memberId}
            onChange={setMemberId}
          />
        ) : (
          <p className="text-small text-[var(--text-tertiary)]">{t('assignments.drawer.pickEntityFirst')}</p>
        )}
      </RailStep>
      <RailStep
        num={5}
        title={t('assignments.drawer.step5')}
        disabled={!question || narrative}
        done={!!question && modes.length > 0}
      >
        <p className="mb-2 text-caption text-[var(--text-tertiary)]">{t('assignments.drawer.modesHint')}</p>
        <div className="grid grid-cols-2 gap-2">
          {MODES.map((m) => {
            const Icon = MODE_ICON[m]
            const unavailable = m === 'Calculator' && !hasCalc
            return (
              <ChoiceCard
                key={m}
                role="checkbox"
                checked={modes.includes(m)}
                disabled={unavailable}
                onClick={() => toggleMode(m)}
                icon={<Icon />}
                label={t(`assignments.mode.${m}`)}
                hint={unavailable ? t('assignments.drawer.noCalculator') : undefined}
              />
            )
          })}
        </div>
        {modes.length > 1 && (
          <p className="mt-2 text-caption text-[var(--text-secondary)]">
            {t('assignments.drawer.tabSwitcher', { modes: modes.map((m) => t(`assignments.mode.${m}`)).join(' · ') })}
          </p>
        )}
      </RailStep>
      <RailStep num={6} title={t('assignments.drawer.step6')} done={!!due}>
        <Field hint={t('assignments.drawer.dueDefault')}>
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            aria-label={t('assignments.drawer.step6')}
            className={controlClass()}
          />
        </Field>
      </RailStep>
      <RailStep
        num={7}
        title={t('assignments.drawer.step7')}
        disabled={!member}
        done={!!raci.reviewerId || !!raci.approverId}
        last
      >
        <RaciFields
          members={members}
          assigneeUserId={member?.userId ?? null}
          value={raci}
          onChange={setRaci}
          departments={departments}
        />
      </RailStep>
    </SideSheet>
  )
}
