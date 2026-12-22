import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, Copy, Lock, RotateCw, Settings2, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { AiAnomalyListItem } from '../../../lib/api/ai'
import { errorMessage, isUnconfiguredError } from '../../../lib/http/client'
import { integrationMissing, useIntegrationStatus } from '../../../lib/integrations'
import { useOrgMarket } from '../../../lib/queries'
import { useFmt } from '../../../lib/fmt'
import { Banner, Button, Section, SkeletonLines, StateBoundary, notify } from '../../../ui'
import { collapseMotion } from '../../../ui/motion'
import { AiLabel } from '../../../components/AiLabel'
import { SeverityPill } from './parts'
import { useNarrateAnomaly, useNarrationList } from './queries'

/**
 * Persisted anomalies (database rows) with an optional AI narrative, cached
 * server-side on the row. Every narrative carries the AI-generated label;
 * when AI is off for the organisation or the deployment the panel says so
 * and keeps earlier narratives readable.
 */
export default function AiNarratives() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const q = useNarrationList()
  const integrations = useIntegrationStatus()
  const market = useOrgMarket()
  const orgOff = !market.loading && !market.aiEnabled
  const aiUnavailable = orgOff || integrationMissing(integrations, 'ai')
  const [openId, setOpenId] = useState<string | null>(null)
  const rows = q.data ?? []

  return (
    <Section title={t('anomalyPage.ai.title')} description={t('anomalyPage.ai.subtitle')} actions={<AiLabel />}>
      {aiUnavailable && (
        <Banner
          tone="neutral"
          icon={<Lock />}
          title={orgOff ? t('anomalyPage.ai.orgOffTitle') : t('anomalyPage.ai.disabledTitle')}
          action={
            orgOff ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/settings')}
                icon={<Settings2 className="h-3.5 w-3.5" />}
              >
                {t('anomalyPage.ai.openSettings')}
              </Button>
            ) : undefined
          }
          className="mb-3"
        >
          {orgOff ? t('anomalyPage.ai.orgOffBody') : t('anomalyPage.ai.deploymentOffBody')}
        </Banner>
      )}
      <div className="surface-paper overflow-hidden">
        <StateBoundary
          loading={q.isPending}
          error={q.error}
          onRetry={() => void q.refetch()}
          compact
          hasData={q.data !== undefined}
          empty={rows.length === 0}
          skeleton={
            <div className="p-5">
              <SkeletonLines lines={4} />
            </div>
          }
          emptyState={{
            variant: 'cleared',
            title: t('anomalyPage.ai.emptyTitle'),
            body: t('anomalyPage.ai.empty'),
            density: 'compact',
          }}
        >
          <ul className="divide-y divide-[var(--border-subtle)]">
            {rows.map((r) => (
              <NarrativeRow
                key={r.id}
                row={r}
                open={openId === r.id}
                aiUnavailable={aiUnavailable}
                orgOff={orgOff}
                onToggle={() => setOpenId((cur) => (cur === r.id ? null : r.id))}
              />
            ))}
          </ul>
        </StateBoundary>
      </div>
    </Section>
  )
}

function NarrativeRow({
  row: r,
  open,
  aiUnavailable,
  orgOff,
  onToggle,
}: {
  row: AiAnomalyListItem
  open: boolean
  aiUnavailable: boolean
  orgOff: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  const narrate = useNarrateAnomaly()
  const [copied, setCopied] = useState(false)
  const aiNotConfigured = t('anomalyPage.errors.aiNotConfigured')
  const hasText = Boolean(r.ai_narrative)
  const locked = aiUnavailable && !hasText
  const d = f.toNumber(r.deviation_pct)
  const failure = narrate.error
    ? isUnconfiguredError(narrate.error)
      ? aiNotConfigured
      : errorMessage(narrate.error)
    : null

  const toggle = () => {
    if (!open && !hasText && !aiUnavailable) narrate.mutate({ id: r.id, regenerate: false })
    onToggle()
  }
  const copy = () => {
    if (!r.ai_narrative) return
    navigator.clipboard.writeText(r.ai_narrative).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      },
      () => notify.error(t('anomalyPage.ai.copyFailed')),
    )
  }

  return (
    <li>
      <div className="grid grid-cols-1 items-center gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityPill severity={r.severity} size="sm" />
            {r.metric && <span className="text-caption tabular-nums text-[var(--text-tertiary)]">{r.metric}</span>}
          </div>
          <p className="mt-1.5 text-small font-semibold text-[var(--text-primary)]">{r.title}</p>
          <p className="mt-0.5 text-caption text-[var(--text-tertiary)]">
            {r.facility_name ?? t('anomalyPage.ai.noFacility')} ·{' '}
            {r.scope != null && /scope|范围/i.test(String(r.scope))
              ? String(r.scope)
              : t('anomalyPage.ai.scope', { scope: r.scope ?? '—' })}
          </p>
        </div>
        <div className="flex items-center justify-between gap-4 md:justify-end">
          <div className="text-right tabular-nums">
            <div className="whitespace-nowrap text-caption text-[var(--text-tertiary)]">
              {f.number(f.toNumber(r.expected_value), { maxFraction: 1 })}{' '}
              <ArrowRight className="-mt-0.5 inline h-3 w-3" aria-hidden />{' '}
              <span className="text-small font-semibold text-[var(--text-primary)]">
                {f.number(f.toNumber(r.actual_value), { maxFraction: 1 })}
              </span>
            </div>
            {d != null && (
              <div
                className={`text-caption font-semibold ${Math.abs(d) > 20 ? 'text-[var(--status-danger)]' : 'text-[var(--text-secondary)]'}`}
              >
                {f.delta(d, { percent: true })}
              </div>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={toggle}
            disabled={locked}
            aria-expanded={open}
            aria-controls={`ai-panel-${r.id}`}
            title={
              locked ? (orgOff ? t('anomalyPage.ai.orgOffTitle') : aiNotConfigured) : t('anomalyPage.ai.explainWithAi')
            }
            icon={
              locked ? <Lock className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5 text-[var(--color-brand)]" />
            }
          >
            {locked
              ? t('anomalyPage.ai.aiOff')
              : open
                ? t('anomalyPage.ai.hide')
                : hasText
                  ? t('anomalyPage.ai.read')
                  : t('anomalyPage.ai.explain')}
          </Button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={`ai-panel-${r.id}`} {...collapseMotion}>
            <div className="mx-5 mb-4 rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <AiLabel />
                {hasText && !narrate.isPending && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={copy}
                      title={t('anomalyPage.ai.copyTitle')}
                      icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    >
                      {copied ? t('anomalyPage.ai.copied') : t('anomalyPage.ai.copy')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => narrate.mutate({ id: r.id, regenerate: true })}
                      disabled={aiUnavailable}
                      title={aiUnavailable ? aiNotConfigured : t('anomalyPage.ai.regenerateTitle')}
                      icon={aiUnavailable ? <Lock className="h-3.5 w-3.5" /> : <RotateCw className="h-3.5 w-3.5" />}
                    >
                      {t('anomalyPage.ai.regenerate')}
                    </Button>
                  </div>
                )}
              </div>
              {narrate.isPending ? (
                <div aria-live="polite">
                  <span className="sr-only">{t('anomalyPage.ai.generating')}</span>
                  <SkeletonLines lines={3} />
                </div>
              ) : failure ? (
                <p role="alert" className="text-small text-[var(--status-danger)]">
                  {failure}
                </p>
              ) : r.ai_narrative ? (
                <>
                  <p className="max-w-[75ch] whitespace-pre-wrap text-small text-[var(--text-primary)]">
                    {r.ai_narrative}
                  </p>
                  <p className="mt-2 text-caption text-[var(--text-tertiary)]">
                    {t('anomalyPage.ai.generatedNote')}
                    {r.ai_narrative_generated_at && (
                      <> · {t('anomalyPage.ai.lastUpdated', { when: f.relative(r.ai_narrative_generated_at) })}</>
                    )}
                  </p>
                </>
              ) : (
                <p className="text-small text-[var(--text-secondary)]">{t('anomalyPage.ai.noNarrative')}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}
