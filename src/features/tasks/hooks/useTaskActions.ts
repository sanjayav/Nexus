import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { errorMessage } from '../../../lib/http/client'
import { notify } from '../../../ui'
import { useUpdateMyAssignment } from '../queries'

/**
 * The two writes My Tasks makes.
 *
 * `update` — a patch from the inline answer panel. It throws on failure:
 * the shared entry surface (ValueEntry) owns the save/submit feedback and
 * needs the error to show its own. After a submit the row folds away once
 * the panel's success moment has played, and glides to "Submitted".
 *
 * `move` — a board drag: a status change with a toast and Undo.
 */
export function useTaskActions(tasks: QuestionAssignment[], collapse: (id: string) => void) {
  const { t } = useTranslation()
  const mutation = useUpdateMyAssignment()
  const { mutateAsync } = mutation
  const timer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current)
    },
    [],
  )

  const update = useCallback(
    async (id: string, patch: Partial<QuestionAssignment>) => {
      const prev = tasks.find((a) => a.id === id)
      await mutateAsync({ id, patch })
      if (patch.status === 'submitted' && prev && prev.status !== 'submitted') {
        if (timer.current) window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => collapse(id), 1400)
      }
    },
    [tasks, mutateAsync, collapse],
  )

  const move = useCallback(
    async (id: string, patch: Partial<QuestionAssignment>) => {
      const prev = tasks.find((a) => a.id === id)
      const failed = (e: unknown) => notify.error(t('tasks.toast.saveFailed'), { description: errorMessage(e) })
      try {
        await mutateAsync({ id, patch })
      } catch (e) {
        failed(e)
        return
      }
      if (prev && patch.status && patch.status !== prev.status) {
        notify.success(
          t('tasks.toast.moved', { code: prev.gri_code, status: t(`workflowStatus.status.${patch.status}`) }),
          {
            undo: () => {
              mutateAsync({ id, patch: { status: prev.status } }).catch(failed)
            },
          },
        )
      }
    },
    [tasks, mutateAsync, t],
  )

  return { update, move }
}
