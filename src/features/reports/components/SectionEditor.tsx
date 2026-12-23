import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2, Lock, PenLine } from 'lucide-react'
import { Button, notify } from '../../../ui'
import { textSwapVariants } from '../../../ui/motion'
import type { Block } from '../../../../shared/reports/lifecycle'
import { formatCitedValue, pendingPlaceholder } from '../../../../shared/reports/format'
import { isApiError } from '../../../lib/http/client'
import type { CitationDto, SectionDto, SourceDto } from '../api'
import { useSectionEditing } from '../queries'
import { chipView, errorMessage } from '../present'
import { chipNode, domToBlocks, insertChipAtCaret, renderBlocks } from '../editorModel'

export interface SectionEditorHandle {
  /** Insert a citation of `source` at the caret. False when the section is not being edited. */
  insert: (source: SourceDto) => boolean
  /** Save pending changes and stop editing (before a workflow action). */
  finish: () => Promise<void>
  editing: boolean
}

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

const AUTOSAVE_MS = 1200
const HEARTBEAT_MS = 4 * 60_000
const CONFLICT = new Set(['conflict', 'locked_by_other', 'not_editable'])

/**
 * The section text with live data chips, typeset as the document reads.
 * Editing takes the section's edit lease on the server (one author at a
 * time); saves carry the base revision and are refused if someone else
 * saved in between.
 */
const SectionEditor = forwardRef<
  SectionEditorHandle,
  {
    reportId: string
    section: SectionDto
    citations: CitationDto[]
    language: 'zh' | 'en'
    onEditingChange: (editing: boolean) => void
  }
>(function SectionEditor({ reportId, section, citations, language, onEditingChange }, ref) {
  const { t, i18n } = useTranslation()
  const server = useSectionEditing(reportId)
  const root = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const [save, setSave] = useState<SaveState>('idle')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [starting, setStarting] = useState(false)
  const revision = useRef(section.revision)
  const fresh = useRef(new Map<string, { assignmentId: string }>())
  const timer = useRef<number | null>(null)
  const savedRange = useRef<Range | null>(null)
  const saving = useRef<Promise<void> | null>(null)
  const dirty = useRef(false)

  const byId = useCallback((id: string) => citations.find((c) => c.id === id), [citations])

  // Re-render the read-only view whenever the server copy changes (never while typing).
  useEffect(() => {
    if (editing || !root.current) return
    revision.current = section.revision
    renderBlocks(root.current, section.body?.blocks ?? [], (id) => chipView(byId(id), language, t), false)
  }, [section.id, section.revision, section.body, editing, byId, language, t])

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
    },
    [],
  )

  const stopEditing = useCallback(() => {
    setEditing(false)
    onEditingChange(false)
  }, [onEditingChange])

  const doSave = useCallback(async () => {
    if (!root.current) return
    const blocks: Block[] = domToBlocks(root.current)
    const ids = new Set(blocks.flatMap((b) => b.runs.flatMap((r) => (r.t === 'cite' ? [r.id] : []))))
    const newCitations = [...fresh.current.entries()]
      .filter(([id]) => ids.has(id))
      .map(([id, v]) => ({ id, assignment_id: v.assignmentId }))
    setSave('saving')
    dirty.current = false
    try {
      const out = await server.save({
        section_id: section.id,
        base_revision: revision.current,
        blocks,
        new_citations: newCitations,
      })
      revision.current = out.revision
      for (const c of newCitations) fresh.current.delete(c.id)
      setSave('saved')
      setSavedAt(new Date())
    } catch (e) {
      setSave('error')
      if (isApiError(e) && CONFLICT.has(e.code)) {
        notify.error(t('reports.editor.conflict'), { description: errorMessage(e, t) })
        stopEditing()
        void server.refresh()
      } else {
        notify.error(t('reports.editor.saveFailed'), { description: errorMessage(e, t) })
      }
    }
  }, [section.id, server, stopEditing, t])

  const flush = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    if (saving.current) await saving.current
    if (dirty.current || fresh.current.size > 0) {
      saving.current = doSave()
      await saving.current
      saving.current = null
    }
  }, [doSave])

  const schedule = () => {
    dirty.current = true
    setSave('dirty')
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      saving.current = doSave().finally(() => {
        saving.current = null
      })
    }, AUTOSAVE_MS)
  }

  const start = async () => {
    setStarting(true)
    try {
      await server.acquire(section.id)
      setEditing(true)
      setSave('idle')
      onEditingChange(true)
      requestAnimationFrame(() => {
        if (!root.current) return
        renderBlocks(root.current, section.body?.blocks ?? [], (id) => chipView(byId(id), language, t), true)
        root.current.focus()
      })
    } catch (e) {
      notify.error(t('reports.editor.cannotEdit'), { description: errorMessage(e, t) })
    } finally {
      setStarting(false)
    }
  }

  const finish = useCallback(async () => {
    if (!editing) return
    await flush()
    await server.release(section.id).catch(() => server.refresh())
    stopEditing()
  }, [editing, flush, section.id, server, stopEditing])

  // Keep the lease alive while editing.
  useEffect(() => {
    if (!editing) return
    const h = window.setInterval(() => {
      void server.acquire(section.id).catch(() => undefined)
    }, HEARTBEAT_MS)
    return () => window.clearInterval(h)
  }, [editing, section.id, server])

  useImperativeHandle(ref, () => ({
    editing,
    finish,
    insert: (source: SourceDto) => {
      if (!editing || !root.current) return false
      const id = crypto.randomUUID()
      fresh.current.set(id, { assignmentId: source.assignmentId })
      const label = language === 'zh' ? source.lineItemZh || source.lineItem : source.lineItem
      const view =
        source.approved && source.value != null
          ? { text: formatCitedValue(source.value, source.unit, language), tone: 'ok' as const, title: label }
          : { text: pendingPlaceholder(label, language), tone: 'pending' as const, title: label }
      insertChipAtCaret(root.current, chipNode(id, view, true), savedRange.current)
      schedule()
      return true
    },
  }))

  const rememberCaret = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && root.current?.contains(sel.anchorNode))
      savedRange.current = sel.getRangeAt(0).cloneRange()
  }

  const empty = !editing && !section.body?.blocks.length
  const status = editing ? save : section.lock ? 'locked' : 'none'

  return (
    <div>
      <div
        className={`mb-3 min-h-9 flex-wrap items-center justify-between gap-2 ${section.can.edit || status !== 'none' ? 'flex' : 'hidden'}`}
      >
        <div className="text-caption text-[var(--text-tertiary)]" aria-live="polite">
          <AnimatePresence initial={false} mode="wait">
            <motion.span
              key={status}
              variants={textSwapVariants}
              initial="initial"
              animate="enter"
              exit="exit"
              className="inline-flex items-center gap-1.5"
            >
              {status === 'saving' && (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  {t('reports.editor.saving')}
                </>
              )}
              {status === 'dirty' && (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-warning)]" aria-hidden />
                  {t('reports.editor.unsaved')}
                </>
              )}
              {status === 'saved' && savedAt && (
                <>
                  <Check className="h-3 w-3 text-[var(--status-success)]" aria-hidden />
                  {t('reports.editor.savedAt', {
                    time: savedAt.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
                  })}
                </>
              )}
              {status === 'error' && (
                <span className="text-[var(--status-danger)]">{t('reports.editor.saveError')}</span>
              )}
              {status === 'idle' && (
                <>
                  <PenLine className="h-3 w-3" aria-hidden />
                  {t('reports.editor.editingHint')}
                </>
              )}
              {status === 'locked' && (
                <>
                  <Lock className="h-3 w-3" aria-hidden />
                  {t('reports.editor.lockedBy', { name: section.lock?.userName ?? '' })}
                </>
              )}
            </motion.span>
          </AnimatePresence>
        </div>
        {section.can.edit &&
          (editing ? (
            <Button size="sm" variant="primary" icon={<Check className="h-3.5 w-3.5" />} onClick={() => void finish()}>
              {t('reports.editor.done')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              icon={<PenLine className="h-3.5 w-3.5" />}
              loading={starting}
              onClick={() => void start()}
            >
              {t('reports.editor.edit')}
            </Button>
          ))}
      </div>
      <div
        ref={root}
        role="textbox"
        aria-multiline="true"
        aria-label={t('reports.editor.aria', { number: section.number, title: section.title })}
        aria-readonly={!editing}
        contentEditable={editing}
        suppressContentEditableWarning
        lang={language === 'zh' ? 'zh-CN' : 'en'}
        onInput={() => {
          if (editing) schedule()
        }}
        onKeyUp={rememberCaret}
        onMouseUp={rememberCaret}
        onBlur={rememberCaret}
        className={[
          'rounded-[var(--radius-lg)] font-serif text-lead text-[var(--text-primary)] outline-none transition-[background-color,box-shadow] duration-fast',
          '[&_p]:mb-4 [&_p:last-child]:mb-0 [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:font-sans [&_h3]:font-semibold',
          editing
            ? '-mx-4 min-h-48 bg-[var(--bg-primary)] px-4 py-3 ring-1 ring-[var(--border-focus)]'
            : empty
              ? 'sr-only'
              : '',
        ].join(' ')}
      />
      {empty && (
        <p className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border-default)] px-5 py-10 text-center text-small text-[var(--text-tertiary)]">
          {section.can.edit ? t('reports.editor.emptyEditable') : t('reports.editor.empty')}
        </p>
      )}
    </div>
  )
})

export default SectionEditor
