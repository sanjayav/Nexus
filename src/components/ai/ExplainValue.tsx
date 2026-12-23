import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ai, type AiExplainValueResponse } from '../../lib/api/ai'
import { errorMessage } from '../../lib/http/client'
import { AiMark, Button } from '../../ui'
import { AiLabel } from '../AiLabel'
import CitedText from './CitedText'
import { SourceList } from './Sources'
import { gateReasonOf, useAiFeature } from './availability'
import { citedInOrder } from './citations'

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; data: AiExplainValueResponse }

/**
 * ExplainValue — "Explain this value": a short AI explanation of one reported
 * value (what it measures, how it compares with the prior year, what the data
 * checks found, whether evidence supports it), built from stored facts and
 * cited. A quiet action until asked; nothing at all when AI is unavailable or
 * the session is read-only.
 */
export default function ExplainValue({ assignmentId, className = '' }: { assignmentId: string; className?: string }) {
  const { t } = useTranslation()
  const feature = useAiFeature('generate')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const abort = useRef<AbortController | null>(null)

  // Another value: the old explanation no longer applies.
  useEffect(() => {
    setState({ kind: 'idle' })
    return () => abort.current?.abort()
  }, [assignmentId])

  if (feature.status === 'off' || feature.status === 'checking') return null

  const run = async () => {
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setState({ kind: 'loading' })
    try {
      const data = await ai.explainValue(assignmentId, ctrl.signal)
      if (!ctrl.signal.aborted) setState({ kind: 'done', data })
    } catch (e) {
      if (ctrl.signal.aborted) return
      const gate = gateReasonOf(e)
      if (gate) {
        feature.refuse(gate)
        setState({ kind: 'idle' })
      } else setState({ kind: 'error', message: errorMessage(e) })
    }
  }

  if (state.kind === 'idle') {
    return (
      <div className={className}>
        <Button size="xs" variant="ghost" className="-ml-2" onClick={() => void run()}>
          {t('entry.explain.action')}
        </Button>
      </div>
    )
  }
  if (state.kind === 'loading') {
    return (
      <AiMark density="compact" role="status" className={className}>
        <p className="text-caption text-[var(--text-secondary)]">{t('entry.explain.loading')}</p>
      </AiMark>
    )
  }
  if (state.kind === 'error') {
    return (
      <div role="alert" className={`border-l-2 border-[var(--status-danger)] pl-3 ${className}`}>
        <p className="text-caption font-medium text-[var(--text-primary)]">{t('entry.explain.failed')}</p>
        <p className="break-words text-caption text-[var(--text-secondary)]">{state.message}</p>
        <Button size="xs" variant="ghost" className="-ml-2 mt-0.5" onClick={() => void run()}>
          {t('entry.explain.retry')}
        </Button>
      </div>
    )
  }
  const { data } = state
  const sources = citedInOrder(data.text, data.citations).map((citation, i) => ({ n: i + 1, citation }))
  return (
    <AiMark
      as="section"
      aria-label={t('entry.explain.title')}
      className={className}
      data-testid="ai-explain"
      label={<AiLabel meta={data} />}
      aside={
        <Button size="xs" variant="ghost" onClick={() => setState({ kind: 'idle' })}>
          {t('entry.explain.hide')}
        </Button>
      }
    >
      <CitedText
        text={data.text}
        citations={data.citations}
        unverified={data.numerals.unverified}
        className="text-small"
      />
      {data.numerals.unverified.length > 0 && (
        <p role="note" className="mt-2 text-caption text-[var(--status-warning)]">
          {t('assistant.flagged.answer', { count: data.numerals.unverified.length })}
        </p>
      )}
      <SourceList sources={sources} className="mt-2" />
    </AiMark>
  )
}
