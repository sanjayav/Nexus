import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Check, Link2, Loader2 } from 'lucide-react'
import type { ConceptPeer, NexusQuestionnaireItem } from '../../../lib/api/collection'
import { getFramework } from '../../../lib/frameworks'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { localizeUnit } from '../../../calculators/labels'
import { StatusPill, Tooltip } from '../../../ui'
import { crossfadeVariants, iconSwapVariants } from '../../../ui/motion'
import { parseNumeric } from '../../../components/value-entry/persist'
import { relativeTime } from '../../../components/value-entry/labels'
import { CellRemoteRing } from './Presence'
import type { DisclosureDocumentCellState } from './DisclosureDocument'

interface DisclosureLineProps {
  item: NexusQuestionnaireItem
  state: DisclosureDocumentCellState | undefined
  isActive: boolean
  readingMode: boolean
  canEdit: boolean
  onFocus: () => void
  onSave: (newValue: number | null) => Promise<void>
  onMove: (dir: 1 | -1) => void
  linkedPeers: ConceptPeer[]
  /** Collaborators focused on this cell (null in reading mode). */
  remoteEditors?: ReactNode
}

const focusCellInput = (id: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-cell-input="${CSS.escape(id)}"]`)?.focus())

/** One disclosure line of the document: label, code and unit, the inline value cell, status and save state. */
export default function DisclosureLine({
  item,
  state,
  isActive,
  readingMode,
  canEdit,
  onFocus,
  onSave,
  onMove,
  linkedPeers,
  remoteEditors,
}: DisclosureLineProps) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const label = itemLabel(item, i18n.language)
  const assignment = state?.assignment ?? null
  const value = assignment?.value ?? null
  const status = assignment?.status ?? 'not_started'
  const unit = item.unit ? localizeUnit(t, item.unit) : null
  // The server says who may change this figure now (preparer, editable status).
  const allowEdit = canEdit && !readingMode && !!assignment?.canEdit

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value != null ? String(value) : '')
  const [invalid, setInvalid] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const errId = `cell-err-${item.id}`
  const metaId = `cell-meta-${item.id}`
  const aria = t('disclosureEditor.document.valueFor', { item: label })

  useEffect(() => {
    if (!editing) setDraft(value != null ? String(value) : '')
  }, [value, editing])

  const startEditing = (seed?: string) => {
    if (!allowEdit) return
    onFocus()
    setEditing(true)
    setInvalid(false)
    if (seed !== undefined) setDraft(seed)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      if (seed === undefined) inputRef.current?.select()
    })
  }

  /** Returns false (and stays in edit mode) when the text isn't a number. */
  const commit = useCallback(async (): Promise<boolean> => {
    const parsed = parseNumeric(draft)
    if (!parsed.ok) {
      setInvalid(true)
      return false
    }
    setEditing(false)
    setInvalid(false)
    if (parsed.value !== value) await onSave(parsed.value)
    return true
  }, [draft, value, onSave])

  const cancel = () => {
    setEditing(false)
    setInvalid(false)
    setDraft(value != null ? String(value) : '')
    focusCellInput(item.id)
  }

  const display = value != null ? f.number(value, { maxFraction: 6 }) : '—'

  return (
    <div
      className={`group relative -mx-3 rounded-[var(--radius-lg)] px-3 py-3 transition-colors duration-micro ${
        isActive && !readingMode ? 'bg-[var(--color-brand-soft)]' : readingMode ? '' : 'hover:bg-[var(--bg-hover)]'
      }`}
      onClick={onFocus}
    >
      {!readingMode && !isActive && <CellRemoteRing cellId={item.id} />}
      {remoteEditors && <div className="absolute right-3 top-2 z-10">{remoteEditors}</div>}

      <div className="mb-2 pr-8">
        <p
          className={
            readingMode ? 'text-lead text-[var(--text-primary)]' : 'text-body font-medium text-[var(--text-primary)]'
          }
        >
          {label}
        </p>
        <p className="mt-0.5 text-caption tabular-nums text-[var(--text-tertiary)]">
          <span className="font-mono">{item.gri_code}</span>
          {item.scope_split
            ? ` · ${t(`disclosureEditor.scope.${item.scope_split}`, { defaultValue: item.scope_split })}`
            : ''}
          {unit ? ` · ${unit}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {readingMode ? (
          <span className="inline-flex items-baseline gap-2" aria-label={aria}>
            <span className="type-figure text-h2 text-[var(--text-primary)]">{display}</span>
            {unit && <span className="text-small text-[var(--text-tertiary)]">{unit}</span>}
            <LinkedBadge peers={linkedPeers} />
          </span>
        ) : editing ? (
          <div className="flex flex-col">
            <div
              className={`flex items-stretch rounded-[var(--radius-md)] border bg-[var(--bg-primary)] shadow-[var(--shadow-focus)] ${invalid ? 'border-[var(--status-danger)]' : 'border-[var(--border-focus)]'}`}
            >
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setInvalid(false)
                }}
                data-cell-input={item.id}
                aria-label={aria}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? errId : undefined}
                onBlur={() => {
                  void commit()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault()
                    const dir = e.key === 'Tab' && e.shiftKey ? -1 : 1
                    void commit().then((ok) => {
                      if (ok) onMove(dir)
                    })
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    cancel()
                  }
                }}
                className="type-figure h-11 w-[200px] bg-transparent px-3 text-h2 text-[var(--text-primary)] outline-none"
              />
              {unit && (
                <span className="flex items-center whitespace-nowrap border-l border-[var(--border-subtle)] px-3 text-caption text-[var(--text-tertiary)]">
                  {unit}
                </span>
              )}
            </div>
            {invalid && (
              <span id={errId} role="alert" className="mt-1 text-caption text-[var(--status-danger)]">
                {t('disclosureEditor.document.invalid')}
              </span>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onFocus()
              startEditing()
            }}
            onFocus={onFocus}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'j') {
                e.preventDefault()
                onMove(1)
              } else if (e.key === 'ArrowUp' || e.key === 'k') {
                e.preventDefault()
                onMove(-1)
              } else if (e.key === 'Enter' || e.key === 'F2') {
                e.preventDefault()
                startEditing()
              } else if (/^[0-9.-]$/.test(e.key) && allowEdit && !e.metaKey && !e.ctrlKey) {
                e.preventDefault()
                startEditing(e.key)
              }
            }}
            data-cell-input={item.id}
            aria-label={aria}
            aria-describedby={metaId}
            className={`inline-flex h-11 min-w-[200px] items-baseline gap-2 rounded-[var(--radius-md)] border bg-[var(--bg-primary)] px-3 text-left outline-none transition-[border-color,box-shadow] duration-micro focus-visible:shadow-[var(--shadow-focus)] ${
              isActive
                ? 'border-[var(--border-focus)] shadow-[var(--shadow-focus)]'
                : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'
            } ${allowEdit ? 'cursor-text' : 'cursor-default'}`}
          >
            <span
              className={`type-figure self-center text-h2 ${value != null ? 'text-[var(--text-primary)]' : 'text-[var(--text-quaternary)]'}`}
            >
              {display}
            </span>
            {unit && <span className="self-center text-caption text-[var(--text-tertiary)]">{unit}</span>}
            <span className="ml-auto self-center">
              <LinkedBadge peers={linkedPeers} />
            </span>
          </button>
        )}

        <span className={readingMode ? 'no-print-status' : undefined}>
          <StatusPill status={status} size="sm" />
        </span>

        <span id={metaId} className="inline-flex min-w-0 items-center gap-1.5 text-caption text-[var(--text-tertiary)]">
          {assignment?.assigneeName && <span className="max-w-[160px] truncate">{assignment.assigneeName}</span>}
          {assignment?.last_updated && (
            <span className="whitespace-nowrap">
              · {t('disclosureEditor.document.updated', { time: relativeTime(t, assignment.last_updated) })}
            </span>
          )}
        </span>

        <SaveIndicator state={state} />
      </div>
    </div>
  )
}

function SaveIndicator({ state }: { state: DisclosureDocumentCellState | undefined }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex min-h-[20px] items-center" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {state?.saveState === 'saving' && (
          <motion.span
            key="saving"
            variants={crossfadeVariants}
            initial="initial"
            animate="enter"
            exit="exit"
            className="inline-flex items-center gap-1 text-caption text-[var(--text-tertiary)]"
          >
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> {t('disclosureEditor.document.saving')}
          </motion.span>
        )}
        {state?.saveState === 'saved' && (
          <motion.span
            key="saved"
            variants={crossfadeVariants}
            initial="initial"
            animate="enter"
            exit="exit"
            className="inline-flex items-center gap-1 text-caption text-[var(--status-success)]"
          >
            <motion.span variants={iconSwapVariants} initial="initial" animate="enter" className="inline-flex">
              <Check className="h-3.5 w-3.5" aria-hidden />
            </motion.span>
            {t('disclosureEditor.document.saved')}
          </motion.span>
        )}
        {state?.saveState === 'error' && (
          <motion.span
            key="error"
            variants={crossfadeVariants}
            initial="initial"
            animate="enter"
            exit="exit"
            className="inline-flex items-center gap-1 text-caption text-[var(--status-danger)]"
          >
            <AlertCircle className="h-3 w-3" aria-hidden />{' '}
            {state.errorMessage || t('disclosureEditor.page.saveFailed')}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}

/** How many other frameworks this value propagates to. */
function LinkedBadge({ peers }: { peers: ConceptPeer[] }) {
  const { t } = useTranslation()
  if (peers.length === 0) return null
  const list = peers
    .map((p) => `${getFramework(p.framework_id)?.code ?? p.framework_id} ${p.gri_code ?? ''}`.trim())
    .join(t('disclosureEditor.document.listSep'))
  const text = t('disclosureEditor.document.alsoAppears', { list })
  return (
    <Tooltip content={text}>
      <span
        className="inline-flex h-5 items-center gap-0.5 rounded-full bg-[var(--color-brand-soft)] px-1.5 text-caption font-semibold tabular-nums text-[var(--color-brand)]"
        aria-label={text}
        role="img"
      >
        <Link2 className="h-3 w-3" aria-hidden />
        {peers.length}
      </span>
    </Tooltip>
  )
}
