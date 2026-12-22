import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ai, type AiReviewSummaryResponse } from '../../../lib/api/ai'
import type { QuestionAssignment } from '../../../lib/api/assignments'
import { itemLabel } from '../../../lib/itemLabel'
import { useFmt } from '../../../lib/fmt'
import { ApiError } from '../../../lib/http/client'
import { AiMark, Button, Skeleton } from '../../../ui'
import { AiLabel } from '../../../components/AiLabel'
import CitedText from '../../../components/ai/CitedText'
import { gateReasonOf, useAiFeature } from '../../../components/ai/availability'
import { useDeclareAiSelection } from '../../../components/ai/pageSelection'

/** Wait this long on an item before asking, so stepping through the list does not ask for every row. */
const SETTLE_MS = 600

function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return settled
}

/**
 * ReviewAiSummary — the AI briefing at the top of a submission: one or two
 * sentences, then what changed, which data checks fired and the state of the
 * evidence. The figures in the strip are computed by the server, not by the
 * model; the wording is labelled AI-generated. Stored per submission version
 * on the server, so reopening an item does not call the model again.
 *
 * Renders nothing when AI is off, not configured or the session is read-only,
 * and collapses to one quiet line when the summary cannot be produced.
 */
export default function ReviewAiSummary({ a }: { a: QuestionAssignment }) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const qc = useQueryClient()
  const feature = useAiFeature('generate')
  const { refuse } = feature
  useDeclareAiSelection({ kind: 'assignment', id: a.id, label: itemLabel(a, i18n.language) })

  const settledId = useSettled(a.id, SETTLE_MS)
  const key = ['ai', 'review-summary', a.id, a.rowVersion, i18n.language] as const
  const q = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => ai.reviewSummary(a.id, { signal }),
    enabled: feature.status === 'ready' && settledId === a.id,
    staleTime: Infinity,
    retry: false,
  })
  const [regenerating, setRegenerating] = useState(false)

  const gate = gateReasonOf(q.error)
  useEffect(() => {
    if (gate) refuse(gate)
  }, [gate, refuse])

  if (feature.status !== 'ready' || gate) return null

  const regenerate = async () => {
    setRegenerating(true)
    try {
      qc.setQueryData<AiReviewSummaryResponse>(key, await ai.reviewSummary(a.id, { regenerate: true }))
    } catch (e) {
      const reason = gateReasonOf(e)
      if (reason) refuse(reason)
    } finally {
      setRegenerating(false)
    }
  }

  if (q.isError) {
    const limited = q.error instanceof ApiError && q.error.status === 429
    return (
      <p
        className="flex flex-wrap items-center gap-x-2 text-caption text-[var(--text-tertiary)]"
        data-testid="ai-review-summary-error"
      >
        {t(limited ? 'assistant.review.limited' : 'assistant.review.failed')}
        <Button size="xs" variant="ghost" onClick={() => void q.refetch()}>
          {t('assistant.review.retry')}
        </Button>
      </p>
    )
  }

  if (!q.data) {
    return (
      <AiMark
        as="section"
        aria-label={t('assistant.review.title')}
        aria-busy="true"
        label={t('assistant.review.loading')}
      >
        <div className="space-y-2 py-0.5" aria-hidden>
          <Skeleton className="h-3.5 w-11/12" />
          <Skeleton className="h-3.5 w-3/5" />
        </div>
      </AiMark>
    )
  }

  const d = q.data
  const delta = d.facts.deltaPct
  const facts: Array<{ label: string; value: string }> = []
  if (d.facts.priorValue != null && d.facts.priorYear != null)
    facts.push({
      label: t('assistant.review.prior', { year: d.facts.priorYear }),
      value: [d.facts.priorValue, d.facts.unit].filter(Boolean).join(' '),
    })
  if (delta != null)
    facts.push({
      label: t('assistant.review.change'),
      value: `${delta > 0 ? '↑ +' : delta < 0 ? '↓ −' : ''}${f.number(Math.abs(delta), { maxFraction: 1 })}%`,
    })
  facts.push({
    label: t('assistant.review.evidence'),
    value: t('assistant.review.files', { count: d.facts.evidenceCount }),
  })
  facts.push({
    label: t('assistant.review.checks'),
    value:
      d.facts.anomalies.length > 0
        ? t('assistant.review.flags', { count: d.facts.anomalies.length })
        : t('assistant.review.noFlags'),
  })

  return (
    <AiMark
      as="section"
      aria-label={t('assistant.review.title')}
      data-testid="ai-review-summary"
      label={<AiLabel meta={d} />}
      aside={
        <>
          <span className="tabular-nums">{f.dateTime(d.generatedAt)}</span>
          <Button
            size="xs"
            variant="ghost"
            loading={regenerating}
            disabled={regenerating}
            onClick={() => void regenerate()}
          >
            {t('assistant.review.regenerate')}
          </Button>
        </>
      }
    >
      <CitedText text={d.summary} citations={d.citations} unverified={d.numerals.unverified} className="text-small" />
      {d.points.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-small">
          {d.points.map((p, i) => (
            <div key={i} className="contents">
              <dt className="whitespace-nowrap text-caption leading-5 text-[var(--text-tertiary)]">
                {t(`assistant.review.kind.${p.kind}`)}
              </dt>
              <dd className="min-w-0">
                <CitedText text={p.text} citations={d.citations} className="text-small" />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <dl
        className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--color-accent-line)] pt-2 text-caption"
        aria-label={t('assistant.review.facts')}
      >
        {facts.map((x) => (
          <div key={x.label} className="flex items-baseline gap-1.5">
            <dt className="text-[var(--text-tertiary)]">{x.label}</dt>
            <dd className="tabular-nums text-[var(--text-primary)]">{x.value}</dd>
          </div>
        ))}
      </dl>
    </AiMark>
  )
}
