import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Tabs } from '../../../ui'
import type { Person, ReportDetail, SectionDto, SourceDto } from '../api'
import DataPanel from '../components/DataPanel'
import SignoffPanel from '../components/SignoffPanel'
import { SectionAssign } from '../components/SectionWorkflow'
import SectionAiPanel from '../ai/SectionAiPanel'
import type { Panel } from './useBuilderNav'

/**
 * The context panel beside the document: 数据 (values to cite), AI 撰写
 * (draft the open section from approved values and insert it), 章节 (who
 * writes and reviews the open section) and 签批 (read-through to publish).
 * The AI tab is a view of this panel only: it is not part of the URL.
 */
export default function ContextPanel({
  d,
  section,
  panel,
  onPanel,
  people,
  canInsert,
  onInsert,
  className = '',
}: {
  d: ReportDetail
  section: SectionDto | null
  panel: Panel
  onPanel: (p: Panel) => void
  people: Person[]
  canInsert: boolean
  onInsert: (s: SourceDto) => void
  className?: string
}) {
  const { t } = useTranslation()
  const drafts = d.me.canSeeDrafts
  // The AI tab sits beside the URL-driven ones; choosing any of those leaves it.
  const [aiOpen, setAiOpen] = useState(false)
  const ai = aiOpen && drafts
  const active = ai ? 'ai' : panel
  return (
    <aside
      aria-label={t('reports.builder.panel')}
      className={`min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-var(--topbar-h)-2rem)] lg:overflow-y-auto ${className}`}
    >
      <div className="sticky top-0 z-[1] bg-[var(--bg-panel)] pb-4">
        <Tabs
          variant="underline"
          aria-label={t('reports.builder.panel')}
          activeTab={active}
          onChange={(id) => {
            setAiOpen(id === 'ai')
            if (id !== 'ai') onPanel(id as Panel)
          }}
          tabs={[
            ...(drafts
              ? [
                  { id: 'data', label: t('reports.builder.tabData') },
                  { id: 'ai', label: t('aiReport.section.tab') },
                  { id: 'section', label: t('reports.builder.tabSection') },
                ]
              : []),
            { id: 'signoff', label: t('reports.builder.tabSignoff') },
          ]}
        />
      </div>
      <div
        role="tabpanel"
        aria-label={
          ai
            ? t('aiReport.section.tab')
            : t(`reports.builder.tab${panel === 'data' ? 'Data' : panel === 'section' ? 'Section' : 'Signoff'}`)
        }
      >
        {ai && <SectionAiPanel d={d} section={section} editing={canInsert} />}
        {!ai && panel === 'data' && drafts && (
          <DataPanel
            reportId={d.report.id}
            section={section}
            citations={d.citations}
            language={d.report.language}
            canInsert={canInsert}
            onInsert={onInsert}
          />
        )}
        {!ai && panel === 'section' && section && drafts && (
          <SectionAssign reportId={d.report.id} section={section} people={people} />
        )}
        {!ai && panel === 'signoff' && <SignoffPanel d={d} />}
      </div>
    </aside>
  )
}
