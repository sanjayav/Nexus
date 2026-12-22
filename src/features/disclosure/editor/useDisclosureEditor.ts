import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { assignmentsApi, conflictCurrent, isEditConflict, type QuestionAssignment } from '../../../lib/api/assignments'
import type { NexusQuestionnaireItem } from '../../../lib/api/collection'
import { errorMessage } from '../../../lib/http/client'
import { persistDraft } from '../../../components/value-entry/persist'
import type { SaveState } from '../../../components/shared/SaveStatus'
import { notify } from '../../../ui'
import { orderItems } from '../../../lib/itemOrder'
import { patchAssignmentCaches } from '../../../lib/queries'
import { useEditorAssignments, useLinkedPeers, useQuestionnaireTree } from '../queries'
import {
  buildBreakdown,
  buildSubsections,
  buildSummary,
  indexAssignments,
  nextStatusFor,
  resolveCell,
  subsectionIdOf,
  workflowStatusOf,
} from './model'
import type { DisclosureDocumentCellState } from './DisclosureDocument'

export type WorkflowAction = 'pass' | 'return'
type CellSave = Pick<DisclosureDocumentCellState, 'saveState' | 'errorMessage'>

const SAVED_FADE_MS = 2000

/**
 * Everything the disclosure editor page needs: the framework's questionnaire
 * and assignments (TanStack Query), the derived progress, the selected cell
 * (synced to `?cell=`; `?code=&line=` deep links from the content index),
 * the inline-cell save pipeline (the same persistDraft as <ValueEntry>) and
 * the reviewer/approver decision.
 */
export function useDisclosureEditor(frameworkId: string) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const tree = useQuestionnaireTree(frameworkId)
  const assignmentsQ = useEditorAssignments()
  const items = useMemo(() => orderItems(tree.data ?? []), [tree.data])
  const byItem = useMemo(() => indexAssignments(assignmentsQ.data ?? [], frameworkId), [assignmentsQ.data, frameworkId])
  const linkedPeers = useLinkedPeers(
    frameworkId,
    useMemo(() => items.map((i) => i.id), [items]),
  )

  const [activeCellId, setActiveCellId] = useState<string | null>(searchParams.get('cell'))
  const [activeSubsectionId, setActiveSubsectionId] = useState<string | null>(null)
  const [cellSaves, setCellSaves] = useState<Partial<Record<string, CellSave>>>({})
  const [editorSave, setEditorSave] = useState<{ state: SaveState; at: number | null }>({ state: 'idle', at: null })
  const [workflowBusy, setWorkflowBusy] = useState(false)
  const anchors = useRef(new Map<string, HTMLElement | null>())

  // The TopBar "+ New value" handoff returns the user to the last framework.
  useEffect(() => {
    try {
      localStorage.setItem('aeiforo_last_framework', frameworkId)
    } catch {
      /* storage unavailable (private mode) */
    }
  }, [frameworkId])

  // URL → state: `?cell=` (fact details "other locations") and `?code=&line=` (content index rows).
  const cellParam = searchParams.get('cell')
  const codeParam = searchParams.get('code')
  const lineParam = searchParams.get('line')
  useEffect(() => {
    if (cellParam) {
      setActiveCellId(cellParam)
      return
    }
    if (codeParam && items.length > 0) {
      const id = resolveCell(items, codeParam, lineParam)
      if (id) setActiveCellId(id)
    }
  }, [cellParam, codeParam, lineParam, items])

  // State → URL: the selected cell is shareable.
  useEffect(() => {
    if (!activeCellId || activeCellId === cellParam) return
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('cell', activeCellId)
        next.delete('code')
        next.delete('line')
        return next
      },
      { replace: true },
    )
  }, [activeCellId, cellParam, setSearchParams])

  const activeItem = useMemo(
    () => (activeCellId ? (items.find((i) => i.id === activeCellId) ?? null) : null),
    [items, activeCellId],
  )
  useEffect(() => {
    if (activeItem) setActiveSubsectionId(subsectionIdOf(activeItem))
  }, [activeItem])

  const subsections = useMemo(() => buildSubsections(items, byItem), [items, byItem])
  const breakdown = useMemo(() => buildBreakdown(items, byItem), [items, byItem])
  const summary = useMemo(() => buildSummary(items, byItem, activeSubsectionId), [items, byItem, activeSubsectionId])
  const completedCells = subsections.reduce((n, s) => n + s.completed, 0)
  const totalCells = subsections.reduce((n, s) => n + s.total, 0)

  const cellState = useMemo<Record<string, DisclosureDocumentCellState>>(() => {
    const out: Record<string, DisclosureDocumentCellState> = {}
    for (const item of items) {
      const save = cellSaves[item.id]
      out[item.id] = {
        assignment: byItem.get(item.id) ?? null,
        saveState: save?.saveState ?? 'idle',
        errorMessage: save?.errorMessage,
      }
    }
    return out
  }, [items, byItem, cellSaves])

  const setCellSave = useCallback((id: string, next: CellSave) => setCellSaves((prev) => ({ ...prev, [id]: next })), [])

  const selectSubsection = useCallback((id: string) => {
    setActiveSubsectionId(id)
    anchors.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const registerSectionAnchor = useCallback((id: string, el: HTMLElement | null) => {
    anchors.current.set(id, el)
  }, [])

  const openCell = useCallback((id: string) => {
    setActiveCellId(id)
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-cell-input="${CSS.escape(id)}"]`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus({ preventScroll: true })
    })
  }, [])

  /** Inline cell commit — the same draft pipeline as <ValueEntry> autosave. */
  const saveRef = useRef<(item: NexusQuestionnaireItem, value: number | null) => Promise<void>>(() => Promise.resolve())
  const saveCell = useCallback(
    async (item: NexusQuestionnaireItem, newValue: number | null) => {
      const assignment = byItem.get(item.id) ?? null
      if (!assignment) {
        notify.message(t('disclosureEditor.page.notAssigned', { code: item.gri_code }))
        return
      }
      const previous = assignment.value ?? null
      setCellSave(item.id, { saveState: 'saving', errorMessage: null })
      setEditorSave((s) => ({ ...s, state: 'saving' }))
      try {
        const result: { saved: QuestionAssignment | null } = { saved: null }
        await persistDraft({
          question: item,
          assignment,
          patchAssignment: async (patch) => {
            result.saved = await assignmentsApi.updateAssignment(assignment.id, patch)
          },
          fields: { value: newValue },
          mode: 'Manual',
        })
        if (result.saved) patchAssignmentCaches(qc, result.saved.id, result.saved)
        else {
          const status =
            assignment.status === 'not_started' || assignment.status === 'rejected' ? 'in_progress' : assignment.status
          patchAssignmentCaches(qc, assignment.id, { value: newValue, status, last_updated: new Date().toISOString() })
        }
        setCellSave(item.id, { saveState: 'saved', errorMessage: null })
        setEditorSave({ state: 'saved', at: Date.now() })
        if (newValue == null && previous != null) {
          notify.message(t('disclosureEditor.page.cleared', { code: item.gri_code }), {
            undo: () => {
              void saveRef.current(item, previous)
            },
          })
        }
        window.setTimeout(() => {
          setCellSaves((prev) =>
            prev[item.id]?.saveState === 'saved'
              ? { ...prev, [item.id]: { saveState: 'idle', errorMessage: null } }
              : prev,
          )
        }, SAVED_FADE_MS)
      } catch (e) {
        const current = conflictCurrent(e)
        if (current) patchAssignmentCaches(qc, current.id, current)
        const msg = isEditConflict(e) ? t('entry.save.conflict') : errorMessage(e)
        setCellSave(item.id, { saveState: 'error', errorMessage: msg })
        setEditorSave((s) => ({ ...s, state: 'error' }))
      }
    },
    [byItem, qc, setCellSave, t],
  )
  useEffect(() => {
    saveRef.current = saveCell
  }, [saveCell])

  /** The rail's entry form saved or submitted — keep the document in step. */
  const onAssignmentChange = useCallback(
    (next: QuestionAssignment) => {
      patchAssignmentCaches(qc, next.id, next)
      setEditorSave({ state: 'saved', at: Date.now() })
    },
    [qc],
  )

  // Reviewer / approver decision. The server enforces the state machine,
  // four-eyes, the named reviewer/approver and entity scope; a return always
  // carries the reviewer's note.
  const decide = useCallback(
    async (action: WorkflowAction, note?: string): Promise<boolean> => {
      const assignment = activeCellId ? byItem.get(activeCellId) : undefined
      if (!assignment) return false
      const trimmed = note?.trim() ?? ''
      if (action === 'return' && !trimmed) return false
      const nextStatus = nextStatusFor(action, assignment)
      setWorkflowBusy(true)
      try {
        const saved = await assignmentsApi.updateAssignment(assignment.id, {
          status: nextStatus,
          ...(action === 'return' ? { comment: trimmed } : {}),
        })
        if (saved) patchAssignmentCaches(qc, saved.id, saved)
        else patchAssignmentCaches(qc, assignment.id, { status: nextStatus, last_updated: new Date().toISOString() })
        const key = nextStatus === 'approved' ? 'approved' : nextStatus === 'reviewed' ? 'reviewed' : 'rejected'
        notify.success(t(`disclosureEditor.page.${key}`, { code: assignment.gri_code }))
        return true
      } catch (e) {
        notify.error(t('disclosureEditor.page.actionFailed'), { description: errorMessage(e) })
        return false
      } finally {
        setWorkflowBusy(false)
      }
    },
    [activeCellId, byItem, qc, t],
  )

  return {
    tree,
    assignments: assignmentsQ,
    items,
    byItem,
    linkedPeersByItem: linkedPeers.data ?? {},
    activeCellId,
    setActiveCellId,
    activeItem,
    activeAssignment: activeCellId ? (byItem.get(activeCellId) ?? null) : null,
    activeSubsectionId,
    selectSubsection,
    registerSectionAnchor,
    openCell,
    subsections,
    breakdown,
    summary,
    completedCells,
    totalCells,
    workflowStatus: workflowStatusOf(completedCells, totalCells),
    cellState,
    saveCell,
    onAssignmentChange,
    editorSave,
    decide,
    workflowBusy,
  }
}
