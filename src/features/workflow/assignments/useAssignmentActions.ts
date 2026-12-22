import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { errorCode, errorMessage } from '../../../lib/http/client'
import { notify, useConfirm } from '../../../ui'
import { useChaseAssignment, useRemoveAssignments, useSetDueDates, type ManyResult } from './queries'

/**
 * The page's row actions with their confirmations and feedback: remove (one
 * or many), move deadlines, and 催办 (chase).
 */
export function useAssignmentActions(assignments: QuestionAssignment[]) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const remover = useRemoveAssignments()
  const dueSetter = useSetDueDates()
  const chaser = useChaseAssignment()
  const { mutateAsync: removeAsync } = remover
  const { mutateAsync: setDueAsync } = dueSetter
  const { mutateAsync: chaseAsync } = chaser

  const report = useCallback(
    (r: ManyResult, done: string, failed: string) => {
      if (r.ok.length) notify.success(t(done, { count: r.ok.length }))
      if (r.failed) notify.error(t(failed, { count: r.failed }), { description: errorMessage(r.firstError) })
    },
    [t],
  )

  /** Asks first; resolves true when at least one row was removed. */
  const remove = useCallback(
    async (ids: string[]): Promise<boolean> => {
      if (ids.length === 0) return false
      const one = ids.length === 1 ? assignments.find((a) => a.id === ids[0]) : undefined
      const ok = await confirm({
        title: one
          ? t('assignments.remove.oneTitle', { code: one.gri_code, name: one.assigneeName })
          : t('assignments.remove.manyTitle', { count: ids.length }),
        description: t('assignments.remove.body', { count: ids.length }),
        confirmLabel: t('assignments.remove.confirm', { count: ids.length }),
        tone: 'destructive',
      })
      if (!ok) return false
      try {
        const r = await removeAsync(ids)
        report(r, 'assignments.remove.done', 'assignments.remove.failed')
        return r.ok.length > 0
      } catch (e) {
        notify.error(t('assignments.remove.failed', { count: ids.length }), { description: errorMessage(e) })
        return false
      }
    },
    [assignments, confirm, removeAsync, report, t],
  )

  const setDue = useCallback(
    async (ids: string[], due: string | null): Promise<boolean> => {
      try {
        const r = await setDueAsync({ ids, due })
        report(r, 'assignments.bulkBar.dueDone', 'assignments.bulkBar.dueFailed')
        return r.ok.length > 0
      } catch (e) {
        notify.error(t('assignments.bulkBar.dueFailed', { count: ids.length }), { description: errorMessage(e) })
        return false
      }
    },
    [report, setDueAsync, t],
  )

  const chase = useCallback(
    async (a: QuestionAssignment, note?: string): Promise<boolean> => {
      try {
        const res = await chaseAsync({ id: a.id, note: note?.trim() || undefined })
        notify.success(t('assignments.chase.sent', { code: a.gri_code, count: res.recipients.length }))
        return true
      } catch (e) {
        const tooSoon = errorCode(e) === 'chase_too_soon'
        notify.error(tooSoon ? t('assignments.chase.tooSoon') : t('assignments.chase.failed'), {
          description: tooSoon ? undefined : errorMessage(e),
        })
        return false
      }
    },
    [chaseAsync, t],
  )

  return {
    remove,
    setDue,
    chase,
    removing: remover.isPending,
    settingDue: dueSetter.isPending,
    chasing: chaser.isPending,
  }
}

export type AssignmentActions = ReturnType<typeof useAssignmentActions>
