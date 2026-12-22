import { useCallback, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import type { ConceptPeer, NexusQuestionnaireItem } from '../../../lib/api/collection'
import { itemSectionLabel, itemSubsectionLabel } from '../../../components/value-entry/labels'
import DisclosureLine from './DisclosureLine'
import { CellRemoteEditors, PublishActiveCell } from './Presence'
import { subsectionIdOf } from './model'

export interface DisclosureDocumentCellState {
  /** Assignment, if one exists for this questionnaire item. */
  assignment: QuestionAssignment | null
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  errorMessage?: string | null
}

export interface DisclosureDocumentProps {
  /** Subsection in view; a tree click scrolls to it. */
  subsectionId: string | null
  /** The framework's questionnaire items. */
  items: NexusQuestionnaireItem[]
  /** Cell state keyed by questionnaire item id. */
  cellState: Record<string, DisclosureDocumentCellState>
  activeCellId: string | null
  onActiveCellChange: (questionnaireItemId: string) => void
  /** Commit of an inline cell — the new number, or null to clear. */
  onSave: (item: NexusQuestionnaireItem, newValue: number | null) => Promise<void>
  readingMode: boolean
  /** Whether the current user may edit values at all (the server still decides per cell). */
  canEdit: boolean
  /** Each subsection registers its element so the tree can scroll to it. */
  registerSectionAnchor: (subsectionId: string, el: HTMLElement | null) => void
  /** Linked-data peers per item (the inline link badge). */
  linkedPeersByItem?: Record<string, ConceptPeer[]>
}

interface Group {
  id: string
  section: string
  subsection: string
  items: NexusQuestionnaireItem[]
}

function groupItems(items: NexusQuestionnaireItem[]): Group[] {
  const map = new Map<string, Group>()
  for (const it of items) {
    const id = subsectionIdOf(it)
    const g = map.get(id) ?? { id, section: it.section, subsection: it.subsection, items: [] }
    g.items.push(it)
    map.set(id, g)
  }
  return Array.from(map.values())
}

const focusCell = (id: string) =>
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-cell-input="${CSS.escape(id)}"]`)
    el?.focus()
    el?.scrollIntoView({ block: 'nearest' })
  })

/**
 * Middle pane: the questionnaire typeset as a document. Each subsection is a
 * group whose heading sticks while you scroll it; each line shows its label,
 * code and unit with the value as an inline cell.
 *
 * Keyboard: ↑/↓ (or j/k) move between cells, Enter or a digit starts
 * editing, Enter/Tab commit and move on, Esc cancels.
 */
export default function DisclosureDocument({
  subsectionId,
  items,
  cellState,
  activeCellId,
  onActiveCellChange,
  onSave,
  readingMode,
  canEdit,
  registerSectionAnchor,
  linkedPeersByItem,
}: DisclosureDocumentProps) {
  const { t } = useTranslation()
  const groups = useMemo(() => groupItems(items), [items])
  const order = useMemo(() => groups.flatMap((g) => g.items.map((it) => it.id)), [groups])

  const move = useCallback(
    (fromId: string, direction: 1 | -1) => {
      const next = order[order.indexOf(fromId) + direction]
      if (!next) return
      onActiveCellChange(next)
      focusCell(next)
    },
    [order, onActiveCellChange],
  )

  useEffect(() => {
    if (!subsectionId) return
    document
      .querySelector<HTMLElement>(`[data-subsection="${CSS.escape(subsectionId)}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [subsectionId])

  return (
    <main
      className="disclosure-document min-w-0 flex-1 overflow-y-auto bg-[var(--bg-primary)]"
      data-reading-mode={readingMode}
    >
      <PublishActiveCell activeCellId={activeCellId} />
      <div
        className={`mx-auto ${readingMode ? 'max-w-[68ch] px-6 py-16 sm:px-8' : 'max-w-[820px] px-4 pb-16 pt-2 sm:px-8 md:px-12'}`}
      >
        {groups.length === 0 && (
          <p className="py-20 text-center text-small text-[var(--text-tertiary)]">
            {t('disclosureEditor.document.empty')}
          </p>
        )}
        {groups.map((group) => (
          <section
            key={group.id}
            data-subsection={group.id}
            ref={(el) => registerSectionAnchor(group.id, el)}
            className="mb-10 scroll-mt-2"
            aria-labelledby={`h-${group.id}`}
          >
            <header className="sticky top-0 z-[5] -mx-4 mb-4 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 pb-3 pt-5 sm:-mx-8 sm:px-8">
              <p className="mb-0.5 text-caption font-medium text-[var(--color-brand)]">
                {itemSectionLabel(t, group.items[0])}
              </p>
              <h2 id={`h-${group.id}`} className={`${readingMode ? 'type-h1' : 'type-h2'} text-[var(--text-primary)]`}>
                {itemSubsectionLabel(t, group.items[0])}
              </h2>
            </header>
            <div className="space-y-2">
              {group.items.map((item) => (
                <DisclosureLine
                  key={item.id}
                  item={item}
                  state={cellState[item.id]}
                  isActive={activeCellId === item.id}
                  readingMode={readingMode}
                  canEdit={canEdit}
                  onFocus={() => onActiveCellChange(item.id)}
                  onSave={(val) => onSave(item, val)}
                  onMove={(dir) => move(item.id, dir)}
                  linkedPeers={linkedPeersByItem?.[item.id] ?? []}
                  remoteEditors={readingMode ? null : <CellRemoteEditors cellId={item.id} />}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  )
}
