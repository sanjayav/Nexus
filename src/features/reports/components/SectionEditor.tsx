import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2, Lock, PenLine } from 'lucide-react'
import Button from '../../../ui/Button'
import { notify } from '../../../ui'
import type { Block } from '../../../../shared/reports/lifecycle'
import { formatCitedValue, pendingPlaceholder } from '../../../../shared/reports/format'
import { reportsApi, ReportApiError, type CitationDto, type SectionDto, type SourceDto } from '../api'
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

/**
 * The section text with live data chips. Editing takes the section's edit
 * lease on the server (one author at a time); saves carry the base revision
 * and are refused if someone else saved in between.
 */
const SectionEditor = forwardRef<SectionEditorHandle, {
  section: SectionDto
  citations: CitationDto[]
  language: 'zh' | 'en'
  onSaved: () => void
  onEditingChange: (editing: boolean) => void
}>(function SectionEditor({ section, citations, language, onSaved, onEditingChange }, ref) {
  const { t } = useTranslation()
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

  const byId = useCallback((id: string) => citations.find(c => c.id === id), [citations])

  // Re-render the read-only view whenever the server copy changes (never while typing).
  useEffect(() => {
    if (editing || !root.current) return
    revision.current = section.revision
    renderBlocks(root.current, section.body?.blocks ?? [], id => chipView(byId(id), language, t), false)
  }, [section.id, section.revision, section.body, editing, byId, language, t])

  // Leaving the section (or the page) releases the lease.
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current)
  }, [])

  const doSave = useCallback(async () => {
    if (!root.current) return
    const blocks: Block[] = domToBlocks(root.current)
    const ids = new Set(blocks.flatMap(b => b.runs.flatMap(r => (r.t === 'cite' ? [r.id] : []))))
    const newCitations = [...fresh.current.entries()].filter(([id]) => ids.has(id)).map(([id, v]) => ({ id, assignment_id: v.assignmentId }))
    setSave('saving')
    dirty.current = false
    try {
      const out = await reportsApi.saveSection({ section_id: section.id, base_revision: revision.current, blocks, new_citations: newCitations })
      revision.current = out.revision
      for (const c of newCitations) fresh.current.delete(c.id)
      setSave('saved')
      setSavedAt(new Date())
      onSaved()
    } catch (e) {
      setSave('error')
      if (e instanceof ReportApiError && (e.code === 'conflict' || e.code === 'locked_by_other' || e.code === 'not_editable')) {
        notify.error(t('reports.editor.conflict'), { description: errorMessage(e, t) })
        setEditing(false)
        onEditingChange(false)
        onSaved()
      } else {
        notify.error(t('reports.editor.saveFailed'), { description: errorMessage(e, t) })
      }
    }
  }, [section.id, onSaved, onEditingChange, t])

  const flush = useCallback(async () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null }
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
      saving.current = doSave().finally(() => { saving.current = null })
    }, AUTOSAVE_MS)
  }

  const start = async () => {
    setStarting(true)
    try {
      await reportsApi.acquireLock(section.id)
      setEditing(true)
      onEditingChange(true)
      requestAnimationFrame(() => {
        if (!root.current) return
        renderBlocks(root.current, section.body?.blocks ?? [], id => chipView(byId(id), language, t), true)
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
    await reportsApi.releaseLock(section.id).catch(() => {})
    setEditing(false)
    onEditingChange(false)
    onSaved()
  }, [editing, flush, section.id, onEditingChange, onSaved])

  // Keep the lease alive while editing.
  useEffect(() => {
    if (!editing) return
    const h = window.setInterval(() => { void reportsApi.acquireLock(section.id).catch(() => {}) }, HEARTBEAT_MS)
    return () => window.clearInterval(h)
  }, [editing, section.id])

  useImperativeHandle(ref, () => ({
    editing,
    finish,
    insert: (source: SourceDto) => {
      if (!editing || !root.current) return false
      const id = crypto.randomUUID()
      fresh.current.set(id, { assignmentId: source.assignmentId })
      const label = language === 'zh' ? (source.lineItemZh || source.lineItem) : source.lineItem
      const view = source.approved && source.value != null
        ? { text: formatCitedValue(source.value, source.unit, language), tone: 'ok' as const, title: label }
        : { text: pendingPlaceholder(label, language), tone: 'pending' as const, title: label }
      insertChipAtCaret(root.current, chipNode(id, view, true), savedRange.current)
      schedule()
      return true
    },
  }))

  const rememberCaret = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && root.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange()
  }

  const empty = !editing && !(section.body?.blocks?.length)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="text-caption text-[var(--text-tertiary)] min-h-[1.25rem]" aria-live="polite">
          {editing && save === 'saving' && <span className="inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />{t('reports.editor.saving')}</span>}
          {editing && save === 'dirty' && t('reports.editor.unsaved')}
          {editing && save === 'saved' && savedAt && <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" />{t('reports.editor.savedAt', { time: savedAt.toLocaleTimeString() })}</span>}
          {editing && save === 'error' && <span className="text-[var(--status-danger)]">{t('reports.editor.saveError')}</span>}
          {!editing && section.lock && <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3" />{t('reports.editor.lockedBy', { name: section.lock.userName ?? '' })}</span>}
        </div>
        {section.can.edit && (
          editing
            ? <Button size="sm" variant="secondary" onClick={() => void finish()}>{t('reports.editor.done')}</Button>
            : <Button size="sm" variant="secondary" icon={<PenLine className="w-3.5 h-3.5" />} loading={starting} onClick={() => void start()}>{t('reports.editor.edit')}</Button>
        )}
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
        onInput={() => { if (editing) schedule() }}
        onKeyUp={rememberCaret}
        onMouseUp={rememberCaret}
        onBlur={rememberCaret}
        className={`min-h-[16rem] rounded-[var(--radius-lg)] px-4 py-3 type-body leading-relaxed text-[var(--text-primary)] outline-none [&_p]:mb-3 [&_h3]:font-semibold [&_h3]:mb-2 ${
          editing ? 'border border-[var(--border-focus)] bg-[var(--bg-primary)]' : 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40'
        }`}
      />
      {empty && <p className="text-small text-[var(--text-tertiary)] mt-2">{section.can.edit ? t('reports.editor.emptyEditable') : t('reports.editor.empty')}</p>}
    </div>
  )
})

export default SectionEditor
