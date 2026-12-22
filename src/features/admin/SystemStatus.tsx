import { useTranslation } from 'react-i18next'
import { RotateCw } from 'lucide-react'
import { Banner, Button, PageHeader, Section, Skeleton, SkeletonLedger, StatLedger, StateBoundary } from '../../ui'
import { useFmt } from '../../lib/fmt'
import { useSystemHealth } from './queries'
import type { HealthResponse } from '../../lib/api/system'
import StatusHero from './system-status/StatusHero'
import ServiceList from './system-status/ServiceList'
import { SLOW_DB_MS, isRegion, overall, regions, services } from './system-status/model'

/**
 * System status — is this deployment working, and what is wired up? One
 * plain-language verdict first (executives), then the figures and every
 * service with its provider (operators). Re-checks every 30 seconds.
 */
export default function SystemStatus() {
  const { t } = useTranslation()
  const f = useFmt()
  const health = useSystemHealth()
  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(f.localeFor(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  // A failed re-check keeps the last good result on screen with a notice.
  const stale = health.isError && health.data !== undefined

  return (
    <div>
      <PageHeader
        title={t('systemStatus.title')}
        description={t('systemStatus.subtitle')}
        meta={
          health.dataUpdatedAt > 0 ? (
            <span className="tabular-nums" data-testid="system-last-checked">
              {t('systemStatus.banner.lastChecked', { time: time(health.dataUpdatedAt) })}
            </span>
          ) : undefined
        }
        actions={
          <Button
            variant="secondary"
            onClick={() => void health.refetch()}
            disabled={health.isFetching}
            icon={<RotateCw className={`h-4 w-4 ${health.isFetching ? 'animate-spin' : ''}`} aria-hidden />}
          >
            {health.isFetching ? t('systemStatus.checking') : t('systemStatus.checkNow')}
          </Button>
        }
      />

      <StateBoundary
        loading={health.isPending}
        error={health.error}
        hasData={health.data !== undefined}
        onRetry={() => void health.refetch()}
        errorState={{ title: t('systemStatus.errors.title'), body: t('systemStatus.errors.body') }}
        skeleton={
          <div className="space-y-8">
            <Skeleton className="h-[92px] w-full" rounded="lg" />
            <SkeletonLedger items={4} />
            <Skeleton className="h-[360px] w-full" rounded="lg" />
          </div>
        }
      >
        {() => health.data && <StatusBody h={health.data} stale={stale ? time(health.dataUpdatedAt) : null} />}
      </StateBoundary>
    </div>
  )
}

function StatusBody({ h, stale }: { h: HealthResponse; stale: string | null }) {
  const { t } = useTranslation()
  const f = useFmt()
  const svc = services(h)
  const reg = regions(h)
  const state = overall(h)
  const latency = h.db.latencyMs
  const storage = h.integrations.storage
  const regionName = (r: string) => (isRegion(r) ? t(`market.fields.residency.options.${r}`) : r)
  const primary = h.dataRegions.primary
  const ready = svc.filter((s) => s.configured).length

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        {stale && <Banner tone="warning" title={t('systemStatus.errors.stale', { time: stale })} />}
        <StatusHero state={state} ready={ready} total={svc.length} />
      </div>

      <StatLedger
        aria-label={t('systemStatus.ledger.label')}
        items={[
          {
            id: 'db',
            label: t('systemStatus.db.title'),
            value: h.db.ok ? t('systemStatus.db.healthy') : t('systemStatus.db.down'),
            tone: h.db.ok ? 'success' : 'danger',
            hint: h.db.ok ? t('systemStatus.db.engine') : (h.db.error ?? t('systemStatus.db.unavailable')),
          },
          {
            id: 'latency',
            label: t('systemStatus.db.latencyLabel'),
            value: h.db.ok && typeof latency === 'number' ? latency : null,
            unit: h.db.ok && typeof latency === 'number' ? t('systemStatus.db.ms') : undefined,
            tone: !h.db.ok || typeof latency !== 'number' ? 'neutral' : latency > SLOW_DB_MS ? 'warning' : 'success',
            hint: t('systemStatus.db.latencyHint'),
          },
          {
            id: 'storage',
            label: t('systemStatus.services.storage.name'),
            value:
              storage.configured && storage.provider
                ? t(`systemStatus.providers.${storage.provider}`)
                : t('systemStatus.integration.notConfigured'),
            tone: storage.configured ? 'success' : 'warning',
            hint:
              storage.provider === 'database' ? t('systemStatus.storage.databaseHint') : t('systemStatus.storage.hint'),
          },
          {
            id: 'region',
            label: t('systemStatus.ledger.primaryRegion'),
            value: primary ? regionName(primary) : h.region,
            tone: 'neutral',
            hint: t('systemStatus.ledger.servedFrom', { region: h.region }),
          },
        ]}
      />

      <Section
        title={t('systemStatus.sections.services')}
        description={t('systemStatus.sections.servicesBody')}
        actions={
          <span className="text-caption tabular-nums text-[var(--text-tertiary)]">
            {t('systemStatus.integration.count', { configured: f.number(ready), total: f.number(svc.length) })}
          </span>
        }
      >
        <ServiceList rows={svc} testId="system-services" staggered />
      </Section>

      <Section
        title={t('systemStatus.sections.residency')}
        description={t('systemStatus.sections.residencyBody', { region: primary ? regionName(primary) : h.region })}
      >
        <ServiceList rows={reg} testId="system-regions" />
      </Section>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] pt-4 text-caption text-[var(--text-tertiary)]">
        <div className="flex gap-1.5">
          <dt>{t('systemStatus.footer.version')}</dt>
          <dd className="font-mono text-[var(--text-secondary)]">{h.version}</dd>
        </div>
        {h.db.schemaVersion && (
          <div className="flex gap-1.5">
            <dt>{t('systemStatus.footer.schema')}</dt>
            <dd className="font-mono text-[var(--text-secondary)]">{h.db.schemaVersion}</dd>
          </div>
        )}
        <div className="flex gap-1.5">
          <dt>{t('systemStatus.footer.probedAt')}</dt>
          <dd className="tabular-nums text-[var(--text-secondary)]">{f.dateTime(h.timestamp, { seconds: true })}</dd>
        </div>
      </dl>
    </div>
  )
}
