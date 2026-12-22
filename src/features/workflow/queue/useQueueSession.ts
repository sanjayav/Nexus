import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useReducedMotion } from 'framer-motion'
import { notify } from '../../../ui'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { KIND_META, SEAL_HOLD_MS, type DecisionAction, type DecisionPhase, type QueueKind } from './kinds'
import { useDecideAssignment } from './queries'

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * One triage session over a queue: the selected row, per-item comment drafts,
 * the decision in flight and the keyboard map.
 *
 *   A pass / approve · R return (comment required) · J / K next / previous · C comment
 *
 * Keys are ignored while typing or while a dialog is open. Decisions are not
 * animated beyond the seal on "pass" (keyboard-driven actions stay instant).
 */
export function useQueueSession(
  kind: QueueKind,
  queue: QuestionAssignment[],
  label: (a: QuestionAssignment) => string,
) {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const meta = KIND_META[kind]
  const { write, commit } = useDecideAssignment()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [commentError, setCommentError] = useState<string | null>(null)
  const [phase, setPhase] = useState<DecisionPhase | null>(null)
  const [clearedCount, setClearedCount] = useState(0)
  const commentRef = useRef<HTMLTextAreaElement>(null)

  // A new queue (kind switch) starts a new session.
  useEffect(() => {
    setClearedCount(0)
  }, [kind])

  // Keep a valid selection: the first row on load, the neighbour after a decision.
  useEffect(() => {
    if (!queue.some((a) => a.id === selectedId)) setSelectedId(queue[0]?.id ?? null)
  }, [queue, selectedId])

  const index = queue.findIndex((a) => a.id === selectedId)
  const selected = index >= 0 ? queue[index] : null
  const comment = selected ? (drafts[selected.id] ?? '') : ''

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    setCommentError(null)
  }, [])

  const go = useCallback(
    (delta: number) => {
      if (!queue.length) return
      const next = Math.min(Math.max((index < 0 ? 0 : index) + delta, 0), queue.length - 1)
      select(queue[next].id)
    },
    [queue, index, select],
  )

  const setComment = (v: string) => {
    if (!selected) return
    setDrafts((d) => ({ ...d, [selected.id]: v }))
    if (commentError && v.trim()) setCommentError(null)
  }

  /** API → (seal) → row leaves, counters tick, neighbour selected → toast with Undo. */
  const decide = async (action: DecisionAction) => {
    const a = selected
    if (!a || phase) return
    const text = (drafts[a.id] ?? '').trim()
    if (action !== 'pass' && !text) {
      setCommentError(
        t(action === 'reject' ? 'workflowQueue.errors.needCommentReject' : `workflowQueue.errors.needComment_${kind}`),
      )
      commentRef.current?.focus()
      return
    }
    setCommentError(null)
    const status = action === 'pass' ? meta.passStatus : action === 'return' ? meta.returnStatus : 'rejected'
    const nextComment = action === 'pass' ? text || a.comment : text
    const prevComment = a.comment ?? ''
    const i = queue.findIndex((r) => r.id === a.id)
    const nextId = i + 1 < queue.length ? queue[i + 1].id : i > 0 ? queue[i - 1].id : null

    setPhase({ id: a.id, action, stage: 'busy' })
    try {
      await write({ id: a.id, status, comment: nextComment })
    } catch (e) {
      setPhase(null)
      notify.error(t('workflowQueue.errors.updateTitle'), { description: errText(e) })
      return
    }
    if (action === 'pass' && !reduce) {
      setPhase({ id: a.id, action, stage: 'sealed' })
      await new Promise((r) => setTimeout(r, SEAL_HOLD_MS))
    }

    commit({ id: a.id, status, comment: nextComment })
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== a.id)))
    select(nextId)
    setPhase(null)
    if (action === 'pass') setClearedCount((c) => c + 1)

    const item = label(a)
    const msg =
      action === 'pass'
        ? t(`workflowQueue.toast.pass_${kind}`, { item })
        : action === 'return'
          ? t(`workflowQueue.toast.return_${kind}`, { item, name: a.assigneeName })
          : t('workflowQueue.toast.reject', { item, name: a.assigneeName })
    const undo = async () => {
      try {
        await write({ id: a.id, status: meta.inputStatus, comment: prevComment })
        commit({ id: a.id, status: meta.inputStatus, comment: prevComment })
        if (action === 'pass') setClearedCount((c) => Math.max(0, c - 1))
        select(a.id)
        notify.message(t('workflowQueue.toast.undone', { item }))
      } catch (e) {
        notify.error(t('workflowQueue.errors.updateTitle'), { description: errText(e) })
      }
    }
    notify.success(msg, {
      undo: () => {
        void undo()
      },
    })
  }

  const decideRef = useRef(decide)
  decideRef.current = decide
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return
      const k = e.key.toLowerCase()
      if (k === 'j') {
        e.preventDefault()
        go(1)
      } else if (k === 'k') {
        e.preventDefault()
        go(-1)
      } else if (k === 'a') {
        e.preventDefault()
        void decideRef.current('pass')
      } else if (k === 'r') {
        e.preventDefault()
        void decideRef.current('return')
      } else if (k === 'c') {
        e.preventDefault()
        commentRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  return {
    selected,
    selectedId,
    index,
    comment,
    setComment,
    commentError,
    commentRef,
    phase,
    clearedCount,
    select,
    go,
    decide,
  }
}
