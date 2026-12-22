import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Deep links into My Tasks, applied once the list has loaded and then
 * removed from the URL (so Back and refresh don't replay them):
 *   ?open=<assignmentId>  — expand that task inline (My Day "Answer now", notifications)
 *   ?day=YYYY-MM-DD       — list only the tasks due that day (the calendars)
 */
export function useTaskDeepLinks(ready: boolean, open: (id: string) => void, pickDay: (iso: string) => void) {
  const [params, setParams] = useSearchParams()
  const handled = useRef<string | null>(null)

  useEffect(() => {
    if (!ready) return
    const key = params.toString()
    if (handled.current === key) return
    handled.current = key
    const id = params.get('open')
    const day = params.get('day')
    if (id) open(id)
    else if (day && ISO_DAY.test(day)) pickDay(day)
    if (id || day) {
      const next = new URLSearchParams(params)
      next.delete('open')
      next.delete('day')
      setParams(next, { replace: true })
    }
  }, [ready, params, setParams, open, pickDay])
}
