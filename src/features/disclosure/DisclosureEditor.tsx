import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getFramework, type Framework } from '../../lib/frameworks'
import { useAuth } from '../../lib/session'
import { hasPermission } from '../../lib/rbac'
import { useIsBelowLg } from '../../lib/breakpoints'
import { useActiveReportingYear } from '../../lib/queries'
import { Banner, Button, EmptyState, StateBoundary } from '../../ui'
import DisclosureProgressBar from './editor/DisclosureProgressBar'
import DisclosureTree from './editor/DisclosureTree'
import DisclosureDocument from './editor/DisclosureDocument'
import DisclosureCellRail from './editor/DisclosureCellRail'
import MobileEditorShell from './editor/MobileEditorShell'
import EditorSkeleton from './editor/EditorSkeleton'
import CollabRoom from './editor/CollabRoom'
import { useDisclosureEditor } from './editor/useDisclosureEditor'
import { useMainHeight } from './editor/useMainHeight'

/**
 * /disclosure-editor/:frameworkId — the document-centric disclosure editor.
 *
 *   Left   subsection tree with per-subsection progress
 *   Middle the questionnaire typeset as a document with inline value cells
 *          (keyboard: ↑/↓ or j/k move, Enter or a digit edits, Esc cancels)
 *   Right  the shared <ValueEntry> for the selected cell, reviewer decisions,
 *          fact details, comments and AI gap analysis
 *
 * `?cell=<itemId>` deep-links a cell; `?code=&line=` (from the disclosure
 * library) resolves to the matching cell. Under lg the panes become tabs.
 */
export default function DisclosureEditor() {
  const { frameworkId = 'gri' } = useParams<{ frameworkId: string }>()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const framework = getFramework(frameworkId)
  if (!framework) {
    return (
      <EmptyState
        variant="error"
        title={t('disclosureEditor.page.notFound')}
        body={t('disclosureEditor.page.noMatch', { id: frameworkId })}
        cta={{
          label: t('disclosureEditor.page.backToLibrary'),
          onClick: () => {
            void navigate('/reports/library')
          },
        }}
      />
    )
  }
  return <Editor key={framework.id} framework={framework} />
}

function Editor({ framework }: { framework: Framework }) {
  const navigate = useNavigate()
  const { t, i18n } = useTranslation()
  const { user, permissions } = useAuth()
  const isBelowLg = useIsBelowLg()
  const activeYear = useActiveReportingYear()
  const [readingMode, setReadingMode] = useState(false)
  const ed = useDisclosureEditor(framework.id)

  const reportingYear = activeYear.kind === 'ready' ? activeYear.year.year : new Date().getFullYear()
  const frameworkName = (i18n.language.startsWith('zh') && framework.nameZh) || framework.name
  const backToLibrary = {
    label: t('disclosureEditor.page.backToLibrary'),
    onClick: () => {
      void navigate('/reports/library')
    },
  }

  if (!ed.tree.isSuccess || ed.items.length === 0 || ed.assignments.isPending) {
    return (
      <EditorFrame>
        <StateBoundary
          loading={ed.tree.isPending || (ed.tree.isSuccess && ed.items.length > 0)}
          error={ed.tree.error}
          onRetry={() => void ed.tree.refetch()}
          errorState={{ title: t('disclosureEditor.page.unableToLoad'), cta: backToLibrary }}
          empty={ed.tree.isSuccess && ed.items.length === 0}
          emptyState={{
            art: 'noData',
            title: t('disclosureEditor.page.emptyTitle'),
            body: t('disclosureEditor.page.emptyBody', { code: framework.code }),
            cta: backToLibrary,
          }}
          skeleton={<EditorSkeleton />}
        >
          {null}
        </StateBoundary>
      </EditorFrame>
    )
  }

  const treeProps = {
    subsections: ed.subsections,
    activeSubsectionId: ed.activeSubsectionId,
    onSelect: ed.selectSubsection,
    readingMode,
  }
  const documentProps = {
    subsectionId: ed.activeSubsectionId,
    items: ed.items,
    cellState: ed.cellState,
    activeCellId: ed.activeCellId,
    onActiveCellChange: ed.setActiveCellId,
    onSave: ed.saveCell,
    readingMode,
    canEdit: hasPermission(permissions, 'data.upload') && !!user,
    registerSectionAnchor: ed.registerSectionAnchor,
    linkedPeersByItem: ed.linkedPeersByItem,
  }
  const railProps = {
    item: ed.activeItem,
    assignment: ed.activeAssignment,
    onWorkflowAction: ed.decide,
    workflowBusy: ed.workflowBusy,
    frameworkId: framework.id,
    reportingYear,
    items: ed.items,
    onOpenCell: ed.openCell,
    onAssignmentChange: ed.onAssignmentChange,
    readingMode,
    summary: ed.summary,
  }

  return (
    <CollabRoom frameworkId={framework.id} activeCellId={ed.activeCellId}>
      <EditorFrame>
        <DisclosureProgressBar
          frameworkName={frameworkName}
          frameworkCode={framework.code}
          reportingYear={reportingYear}
          workflowStatus={ed.workflowStatus}
          completedCells={ed.completedCells}
          totalCells={ed.totalCells}
          breakdown={ed.breakdown}
          readingMode={readingMode}
          onToggleReadingMode={() => setReadingMode((m) => !m)}
          saveState={ed.editorSave.state}
          savedAt={ed.editorSave.at}
        />
        {activeYear.kind === 'none' && (
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 sm:px-6">
            <Banner
              tone="warning"
              title={t('reportingYear.none.title')}
              action={
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={activeYear.reload}>
                    {t('reportingYear.none.retry')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      void navigate('/admin/periods')
                    }}
                  >
                    {t('reportingYear.none.cta')}
                  </Button>
                </div>
              }
            >
              {t('reportingYear.none.inlineBody')}
            </Banner>
          </div>
        )}
        {isBelowLg ? (
          <MobileEditorShell
            treeProps={treeProps}
            documentProps={documentProps}
            railProps={railProps}
            showDetails={!readingMode}
          />
        ) : (
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <DisclosureTree {...treeProps} />
            <DisclosureDocument {...documentProps} />
            {!readingMode && <DisclosureCellRail {...railProps} />}
          </div>
        )}
      </EditorFrame>
    </CollabRoom>
  )
}

/** Full-bleed frame: cancels the shell gutters and fills the scroll area exactly. */
function EditorFrame({ children }: { children: ReactNode }) {
  const height = useMainHeight()
  return (
    <div
      className="-mx-4 -mb-16 -mt-6 flex flex-col sm:-mx-6 lg:-mx-10 lg:-mt-8"
      style={{ height: height ?? 'calc(100dvh - var(--topbar-h))' }}
    >
      {children}
    </div>
  )
}
