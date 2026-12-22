import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import CommentThread from '../../../components/CommentThread'
import { Tabs } from '../../../ui'
import { crossfadeVariants } from '../../../ui/motion'
import CellPanel from './CellPanel'
import GapAnalysisPanel from './GapAnalysisPanel'
import RailSummary from './RailSummary'
import type { RailSectionSummary } from './model'
import type { WorkflowAction } from './useDisclosureEditor'

export type { RailSectionSummary } from './model'
export type { WorkflowAction } from './useDisclosureEditor'

export interface DisclosureCellRailProps {
  item: NexusQuestionnaireItem | null
  assignment: QuestionAssignment | null
  /** Reviewer / approver decision. Resolves true when it went through. */
  onWorkflowAction: (action: WorkflowAction, note?: string) => Promise<boolean>
  workflowBusy?: boolean
  /** `desktop` (rail ≥ xl) or `inline` (inside the mobile shell). */
  variant?: 'desktop' | 'inline'
  frameworkId: string
  reportingYear: number
  /** All questionnaire items of the framework (gap analysis "Open" buttons). */
  items: NexusQuestionnaireItem[]
  /** Focus a cell (gap analysis "Open", summary "Next empty cell"). */
  onOpenCell?: (questionnaireItemId: string) => void
  /** Optimistic sync after the entry form saves or submits. */
  onAssignmentChange?: (next: QuestionAssignment) => void
  readingMode?: boolean
  summary?: RailSectionSummary | null
}

type RailTab = 'fact' | 'comments' | 'gap'

/**
 * Right rail: the selected cell (shared <ValueEntry>, decisions, fact details,
 * audit trail), its discussion, and AI gap analysis. With nothing selected it
 * summarises the subsection in view.
 */
export default function DisclosureCellRail({
  item,
  assignment,
  onWorkflowAction,
  workflowBusy = false,
  variant = 'desktop',
  frameworkId,
  reportingYear,
  items,
  onOpenCell,
  onAssignmentChange,
  readingMode = false,
  summary,
}: DisclosureCellRailProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<RailTab>('fact')
  const inline = variant === 'inline'

  return (
    <aside
      className={
        inline
          ? 'flex h-full w-full flex-col overflow-y-auto bg-[var(--bg-primary)]'
          : 'hidden min-h-0 w-[380px] flex-shrink-0 flex-col self-stretch overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-primary)] xl:flex'
      }
      aria-label={t('disclosureEditor.rail.aria')}
    >
      <div className="sticky top-0 z-20 bg-[var(--bg-primary)] px-5">
        <Tabs
          variant="underline"
          aria-label={t('disclosureEditor.rail.tabsAria')}
          activeTab={tab}
          onChange={(id) => setTab(id as RailTab)}
          tabs={[
            { id: 'fact', label: t('disclosureEditor.rail.tabEntry') },
            { id: 'comments', label: t('disclosureEditor.rail.tabComments') },
            { id: 'gap', label: t('disclosureEditor.rail.tabGap') },
          ]}
        />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab === 'fact' ? `fact-${item?.id ?? 'none'}` : tab}
          variants={crossfadeVariants}
          initial="initial"
          animate="enter"
          exit="exit"
          className="flex min-h-0 flex-1 flex-col"
          role="tabpanel"
        >
          {tab === 'gap' ? (
            <GapAnalysisPanel
              frameworkId={frameworkId}
              reportingYear={reportingYear}
              items={items}
              onOpenCell={onOpenCell}
            />
          ) : !item ? (
            <RailSummary summary={summary ?? null} onOpenCell={onOpenCell} />
          ) : tab === 'fact' ? (
            <CellPanel
              item={item}
              assignment={assignment}
              onWorkflowAction={onWorkflowAction}
              workflowBusy={workflowBusy}
              frameworkId={frameworkId}
              reportingYear={reportingYear}
              onAssignmentChange={onAssignmentChange}
              readingMode={readingMode}
            />
          ) : (
            <div className="p-5">
              {assignment ? (
                <CommentThread assignmentId={assignment.id} />
              ) : (
                <p className="text-caption text-[var(--text-tertiary)]">{t('disclosureEditor.rail.commentsEmpty')}</p>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </aside>
  )
}
