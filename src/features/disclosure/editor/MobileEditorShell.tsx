import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft } from 'lucide-react'
import { Button, Tabs } from '../../../ui'
import DisclosureTree, { type DisclosureTreeProps } from './DisclosureTree'
import DisclosureDocument, { type DisclosureDocumentProps } from './DisclosureDocument'
import DisclosureCellRail, { type DisclosureCellRailProps } from './DisclosureCellRail'

type MobileTab = 'sections' | 'document' | 'details'

interface MobileEditorShellProps {
  treeProps: DisclosureTreeProps
  documentProps: DisclosureDocumentProps
  railProps: DisclosureCellRailProps
  /** Reading mode hides the details pane, as it hides the rail on desktop. */
  showDetails: boolean
}

/**
 * The editor under lg: one pane at a time behind tabs (Sections · Document ·
 * Details). Picking a section jumps to the document; tapping a cell jumps to
 * its details; Back returns to the document. Layout only — every callback is
 * forwarded to the same pane components as desktop.
 */
export default function MobileEditorShell({
  treeProps,
  documentProps,
  railProps,
  showDetails,
}: MobileEditorShellProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<MobileTab>('document')
  const hasCell = !!documentProps.activeCellId

  const tabs = [
    { id: 'sections', label: t('disclosureEditor.mobile.sections') },
    { id: 'document', label: t('disclosureEditor.mobile.document') },
    ...(showDetails && hasCell ? [{ id: 'details', label: t('disclosureEditor.mobile.details') }] : []),
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:hidden">
      <div className="sticky top-0 z-20 bg-[var(--bg-primary)] px-4">
        <Tabs
          variant="underline"
          aria-label={t('disclosureEditor.mobile.tabsAria')}
          tabs={tabs}
          activeTab={tab}
          onChange={(id) => setTab(id as MobileTab)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === 'sections' && (
          <DisclosureTree
            {...treeProps}
            onSelect={(id) => {
              treeProps.onSelect(id)
              setTab('document')
            }}
            readingMode={false}
            variant="inline"
          />
        )}
        {tab === 'document' && (
          <div className="flex h-full flex-col">
            <DisclosureDocument
              {...documentProps}
              onActiveCellChange={(id) => {
                documentProps.onActiveCellChange(id)
                if (showDetails) setTab('details')
              }}
            />
          </div>
        )}
        {tab === 'details' && showDetails && (
          <div className="flex h-full flex-col bg-[var(--bg-primary)]">
            <div className="border-b border-[var(--border-subtle)] px-2 py-2">
              <Button
                variant="ghost"
                size="lg"
                onClick={() => setTab('document')}
                aria-label={t('disclosureEditor.mobile.backToDocument')}
                icon={<ChevronLeft className="h-4 w-4" aria-hidden />}
              >
                {t('common.back')}
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <DisclosureCellRail {...railProps} variant="inline" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
