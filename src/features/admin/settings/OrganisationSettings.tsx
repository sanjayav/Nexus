import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight,
  Building2,
  CalendarRange,
  KeyRound,
  Network,
  ScrollText,
  Activity,
  Users,
  Plus,
} from 'lucide-react'
import type { ReportingPeriod } from '../../../lib/api/org'
import { useOrgBrand, useOrgSettings, usePeriods } from '../../../lib/queries'
import { FRAMEWORKS, useFramework } from '../../../lib/frameworks'
import { useFmt } from '../../../lib/fmt'
import { ButtonLink, Skeleton, StateBoundary, StatusPill } from '../../../ui'
import type { SettingsTab } from './tabModel'
import { SettingsSection } from '../../../components/settings/primitives'

const PERIOD_TONE: Record<ReportingPeriod['status'], 'neutral' | 'success' | 'warning' | 'brand'> = {
  setup: 'neutral',
  active: 'success',
  locked: 'warning',
  published: 'brand',
  archived: 'neutral',
}

/**
 * Organisation tab: who this organisation is, a one-glance summary of its
 * other settings (each opens its tab), the reporting period in progress and,
 * for admins, the administration shortcuts.
 */
export default function OrganisationSettings({
  canEdit,
  onOpenTab,
}: {
  canEdit: boolean
  onOpenTab: (tab: SettingsTab) => void
}) {
  const { t } = useTranslation()
  const brand = useOrgBrand()
  const { enabled } = useFramework()
  const { data, isPending: settingsLoading } = useOrgSettings()
  const enabledCount = FRAMEWORKS.filter((f) => enabled.includes(f.id)).length

  const summary: Array<{ id: string; label: string; value: ReactNode; tab: SettingsTab }> = [
    {
      id: 'market',
      label: t('settings.org.summary.market'),
      value: data ? t(`market.market.${data.settings.market}.label`) : null,
      tab: 'market',
    },
    {
      id: 'residency',
      label: t('settings.org.summary.residency'),
      value: data
        ? data.settings.data_residency_region
          ? t(`market.fields.residency.options.${data.settings.data_residency_region}`)
          : t('settings.org.summary.notSet')
        : null,
      tab: 'market',
    },
    {
      id: 'ai',
      label: t('settings.org.summary.ai'),
      value: data
        ? !data.ai.enabled
          ? t('settings.ai.state.off')
          : data.ai.configured
            ? data.ai.provider_label
            : t('settings.ai.state.notConfigured')
        : null,
      tab: 'ai',
    },
    {
      id: 'frameworks',
      label: t('settings.org.summary.frameworks'),
      value: t('settings.org.summary.frameworksValue', { count: enabledCount }),
      tab: 'frameworks',
    },
  ]

  return (
    <div>
      <section className="surface-paper p-5 sm:p-6" aria-label={t('settings.org.heroAria')}>
        <div className="flex items-start gap-4">
          <span
            aria-hidden
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
          >
            <Building2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-caption text-[var(--text-tertiary)]">{t('settings.org.kicker')}</div>
            <h2 className="type-h2 mt-0.5 break-words text-[var(--text-primary)]">{brand.name}</h2>
            {(brand.legal_name || brand.headquarters) && (
              <p className="mt-0.5 text-small text-[var(--text-secondary)]">
                {[brand.legal_name, brand.headquarters].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--border-subtle)] lg:grid-cols-4">
          {summary.map((s) => (
            <div key={s.id} className="bg-[var(--bg-primary)]">
              <button
                type="button"
                onClick={() => onOpenTab(s.tab)}
                className="group flex h-full w-full flex-col items-start gap-1 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand)]"
              >
                <dt className="text-caption text-[var(--text-tertiary)]">{s.label}</dt>
                <dd className="flex w-full items-center justify-between gap-2 text-small font-semibold text-[var(--text-primary)]">
                  <span className="truncate">
                    {s.value ?? (settingsLoading ? <Skeleton className="inline-block h-4 w-20 align-middle" /> : '—')}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 flex-shrink-0 text-[var(--text-quaternary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--text-secondary)]"
                    aria-hidden
                  />
                </dd>
              </button>
            </div>
          ))}
        </dl>
      </section>

      <SettingsSection title={t('settings.org.period.title')} description={t('settings.org.period.description')}>
        <ActivePeriod canEdit={canEdit} />
      </SettingsSection>

      {canEdit && (
        <SettingsSection title={t('settings.org.admin.title')} description={t('settings.org.admin.description')}>
          <ul className="surface-paper divide-y divide-[var(--border-subtle)] overflow-hidden">
            {[
              { to: '/admin/users', icon: Users, key: 'users' },
              { to: '/setup?step=entities', icon: Network, key: 'structure' },
              { to: '/admin/periods', icon: CalendarRange, key: 'periods' },
              { to: '/admin/api-keys', icon: KeyRound, key: 'apiKeys' },
              { to: '/admin/scim', icon: KeyRound, key: 'scim' },
              { to: '/admin/audit', icon: ScrollText, key: 'audit' },
              { to: '/admin/system-status', icon: Activity, key: 'status' },
            ].map(({ to, icon: Icon, key }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand)] sm:px-5"
                >
                  <Icon className="h-4 w-4 flex-shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-small font-medium text-[var(--text-primary)]">
                      {t(`settings.org.admin.links.${key}.label`)}
                    </span>
                    <span className="block text-caption text-[var(--text-tertiary)]">
                      {t(`settings.org.admin.links.${key}.hint`)}
                    </span>
                  </span>
                  <ArrowRight
                    className="h-4 w-4 flex-shrink-0 text-[var(--text-quaternary)] transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
    </div>
  )
}

function ActivePeriod({ canEdit }: { canEdit: boolean }) {
  const { t } = useTranslation()
  const f = useFmt()
  const { active: framework } = useFramework()
  const periods = usePeriods()
  const scoped = (periods.data ?? []).filter((p) => p.framework_id === framework.id)
  const current = scoped.find((p) => p.status === 'active') ?? scoped.find((p) => p.status === 'setup') ?? scoped.at(0)

  return (
    <StateBoundary
      loading={periods.isPending}
      error={periods.error}
      hasData={periods.data !== undefined}
      onRetry={() => void periods.refetch()}
      compact
      empty={!current}
      emptyState={{
        art: 'setup',
        title: t('settings.org.period.emptyTitle'),
        body: t('settings.org.period.emptyBody'),
        cta: canEdit
          ? { label: t('settings.org.period.create'), to: '/admin/periods?new=1', icon: <Plus className="h-4 w-4" /> }
          : undefined,
        framed: true,
      }}
      skeleton={
        <div className="surface-paper p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-3 h-3 w-64" />
        </div>
      }
    >
      {() =>
        current && (
          <div className="surface-paper flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-h3 text-[var(--text-primary)]">{current.label}</span>
                <StatusPill tone={PERIOD_TONE[current.status]} dot={current.status === 'active'}>
                  {t(`settings.org.period.status.${current.status}`)}
                </StatusPill>
              </div>
              <p className="mt-1 text-small text-[var(--text-secondary)]">
                {current.start_date && current.end_date
                  ? `${f.date(current.start_date)} – ${f.date(current.end_date)}`
                  : t('settings.org.period.noDates')}
                {current.submission_deadline && (
                  <>
                    {' · '}
                    <span className="whitespace-nowrap">
                      {t('settings.org.period.deadline', { date: f.date(current.submission_deadline) })}
                    </span>
                  </>
                )}
              </p>
            </div>
            <ButtonLink to="/admin/periods" className="self-start sm:self-auto">
              {t('settings.org.period.manage')}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          </div>
        )
      }
    </StateBoundary>
  )
}
