import { useId, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ChevronDown, History, ScrollText, Undo2 } from 'lucide-react'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { itemLabel } from '../../../lib/itemLabel'
import { useAuth } from '../../../lib/session'
import { Button, StatusPill, Textarea } from '../../../ui'
import { collapseMotion, transition } from '../../../ui/motion'
import ValueEntry from '../../../components/value-entry/ValueEntry'
import AuditTrail from './AuditTrail'
import FactDetailsPanel from './FactDetailsPanel'
import type { WorkflowAction } from './useDisclosureEditor'

interface CellPanelProps {
  item: NexusQuestionnaireItem
  assignment: QuestionAssignment | null
  onWorkflowAction: (action: WorkflowAction, note?: string) => Promise<boolean>
  workflowBusy: boolean
  frameworkId: string
  reportingYear: number
  onAssignmentChange?: (next: QuestionAssignment) => void
  readingMode: boolean
}

/** The selected cell in the rail: heading, reviewer decision, the shared entry form, fact details and audit trail. */
export default function CellPanel({
  item,
  assignment,
  onWorkflowAction,
  workflowBusy,
  frameworkId,
  reportingYear,
  onAssignmentChange,
  readingMode,
}: CellPanelProps) {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const status = assignment?.status ?? 'not_started'
  // The server decides (state machine, four-eyes, named reviewer/approver, entity scope).
  const canDecide = !!assignment && !readingMode && (assignment.canReview || assignment.canApprove)
  const passLabel =
    assignment?.canReview && status === 'submitted'
      ? t('disclosureEditor.rail.passReview')
      : t('disclosureEditor.rail.approve')
  const allowEdit = !!user && !readingMode && !!assignment?.canEdit
  const fullPageHref = `/data/entry/${encodeURIComponent(item.id)}${assignment ? `?assignment=${encodeURIComponent(assignment.id)}` : ''}`

  return (
    <div className="flex flex-col">
      <header className="px-5 pb-4 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-caption text-[var(--text-tertiary)]">{item.gri_code}</span>
          <StatusPill status={status} size="sm" />
          {assignment?.is_overdue && <StatusPill status="overdue" size="sm" />}
        </div>
        <h2 className="type-h3 mt-1 text-[var(--text-primary)]">{itemLabel(item, i18n.language)}</h2>
        {assignment?.assigneeName && (
          <p className="mt-1 text-caption text-[var(--text-tertiary)]">
            {t('disclosureEditor.rail.assignedToName', { name: assignment.assigneeName })}
          </p>
        )}
        {canDecide && (
          <DecisionBlock
            key={`${assignment.id}:${status}`}
            passLabel={passLabel}
            busy={workflowBusy}
            onAction={onWorkflowAction}
          />
        )}
      </header>

      <div className="border-t border-[var(--border-subtle)] pt-4">
        <ValueEntry
          key={`${item.id}:${assignment?.id ?? 'none'}`}
          variant="rail"
          question={item}
          assignment={assignment}
          readOnly={!allowEdit}
          onAssignmentChange={onAssignmentChange}
          fullPageHref={fullPageHref}
        />
      </div>

      <Collapsible
        title={t('disclosureEditor.rail.factDetails')}
        icon={<ScrollText className="h-3.5 w-3.5" aria-hidden />}
      >
        <FactDetailsPanel
          item={item}
          assignment={assignment}
          reportingYear={reportingYear}
          currentFrameworkId={frameworkId}
        />
      </Collapsible>
      <Collapsible title={t('disclosureEditor.rail.audit')} icon={<History className="h-3.5 w-3.5" aria-hidden />}>
        <AuditTrail assignment={assignment} />
      </Collapsible>
    </div>
  )
}

function Collapsible({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <section className="border-t border-[var(--border-subtle)]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-full items-center justify-between gap-2 px-5 text-small font-medium text-[var(--text-primary)] transition-colors duration-micro hover:bg-[var(--bg-hover)]"
      >
        <span className="inline-flex items-center gap-2">
          <span className="text-[var(--text-tertiary)]">{icon}</span>
          {title}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={transition.fast}>
          <ChevronDown className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} {...collapseMotion}>
            <div className="px-5 pb-5 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function DecisionBlock({
  passLabel,
  busy,
  onAction,
}: {
  passLabel: string
  busy: boolean
  onAction: (a: WorkflowAction, note?: string) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [returning, setReturning] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState(false)
  const id = useId()

  const sendBack = async () => {
    if (!note.trim()) {
      setError(true)
      return
    }
    if (await onAction('return', note.trim())) {
      setReturning(false)
      setNote('')
    }
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex gap-2">
        <Button
          className="flex-1 whitespace-nowrap"
          onClick={() => void onAction('pass')}
          loading={busy && !returning}
          disabled={busy}
          icon={<CheckCircle2 className="h-4 w-4" aria-hidden />}
        >
          {passLabel}
        </Button>
        <Button
          variant="secondary"
          className="flex-1 whitespace-nowrap"
          aria-expanded={returning}
          aria-controls={id}
          onClick={() => setReturning((r) => !r)}
          disabled={busy}
          icon={<Undo2 className="h-4 w-4" aria-hidden />}
        >
          {t('disclosureEditor.rail.reject')}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {returning && (
          <motion.div id={id} {...collapseMotion}>
            <div className="space-y-2 pt-1">
              <Textarea
                label={t('disclosureEditor.rail.returnNoteLabel')}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                  if (e.target.value.trim()) setError(false)
                }}
                rows={3}
                placeholder={t('disclosureEditor.rail.returnNotePlaceholder')}
                error={error ? t('disclosureEditor.rail.returnNoteRequired') : undefined}
                required
              />
              <Button variant="danger" fullWidth onClick={() => void sendBack()} loading={busy} disabled={busy}>
                {t('disclosureEditor.rail.sendBack')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
