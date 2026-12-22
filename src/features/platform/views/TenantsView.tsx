import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Search } from 'lucide-react'
import {
  Button,
  Input,
  PageHeader,
  SegmentedControl,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  StatusPill,
  Table,
  TableFrame,
  TableToolbar,
  Td,
  Th,
  Tr,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { TenantRow } from '../api'
import { useTenants } from '../queries'
import { regionLabel } from '../labels'
import { isOnTrial, isSettingUp, isTrialExpired, needsAttention } from '../trialFacts'
import TrialBadge from '../components/TrialBadge'

type Filter = 'all' | 'trial' | 'setup' | 'attention' | 'suspended'

const FILTERS: Record<Filter, (x: TenantRow) => boolean> = {
  all: () => true,
  trial: isOnTrial,
  setup: isSettingUp,
  attention: needsAttention,
  suspended: (x) => x.status === 'suspended',
}

/**
 * Tenants: who is on the platform, who is trialling (days left / expired /
 * self-serve), setup progress and health. A row opens the tenant sheet.
 * Tenant ESG data is never shown here.
 */
export default function TenantsView({
  openRequests,
  onOpen,
  onProvision,
  onShowRequests,
}: {
  openRequests: number
  onOpen: (id: string) => void
  onProvision: () => void
  onShowRequests: () => void
}) {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const tenants = useTenants()
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const zh = i18n.language.startsWith('zh')
  const list = useMemo(() => tenants.data ?? [], [tenants.data])

  const counts = useMemo(
    () =>
      Object.fromEntries((Object.keys(FILTERS) as Filter[]).map((k) => [k, list.filter(FILTERS[k]).length])) as Record<
        Filter,
        number
      >,
    [list],
  )
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return list.filter(
      (x) =>
        FILTERS[filter](x) &&
        (!needle ||
          [x.name, x.nameZh, x.legalName, x.legalNameZh, x.uscc, x.id, x.slug].some((v) =>
            v?.toLowerCase().includes(needle),
          )),
    )
  }, [list, filter, q])

  return (
    <>
      <PageHeader
        title={t('console.tenants.title')}
        description={t('console.tenants.intro')}
        actions={
          <Button
            onClick={onProvision}
            icon={<Plus className="h-4 w-4" aria-hidden />}
            data-testid="console-new-tenant"
          >
            {t('console.tenants.new')}
          </Button>
        }
      />
      <StatLedger
        className="mb-8"
        loading={tenants.isPending}
        items={[
          { id: 'total', label: t('console.kpi.tenants'), value: list.length },
          {
            id: 'trial',
            label: t('console.kpi.onTrial'),
            value: list.filter((x) => isOnTrial(x) && !isTrialExpired(x)).length,
            onClick: () => setFilter('trial'),
          },
          {
            id: 'expired',
            label: t('console.kpi.expired'),
            value: list.filter(isTrialExpired).length,
            tone: 'warning',
          },
          {
            id: 'requests',
            label: t('console.kpi.openRequests'),
            value: openRequests,
            tone: openRequests > 0 ? 'brand' : 'neutral',
            onClick: onShowRequests,
          },
        ]}
      />
      <StateBoundary
        loading={tenants.isPending}
        error={tenants.error}
        onRetry={() => void tenants.refetch()}
        empty={tenants.isSuccess && shown.length === 0}
        skeleton={<SkeletonTable rows={8} cols={6} framed />}
        errorState={{ title: t('console.tenants.errorTitle') }}
        emptyState={
          list.length === 0
            ? {
                art: 'setup',
                title: t('console.tenants.emptyTitle'),
                body: t('console.tenants.emptyBody'),
                cta: { label: t('console.tenants.new'), onClick: onProvision },
                framed: true,
              }
            : {
                variant: 'filtered',
                title: t('console.tenants.noMatch'),
                onClearFilters: () => {
                  setQ('')
                  setFilter('all')
                },
                framed: true,
              }
        }
      >
        <TableFrame
          toolbar={
            <TableToolbar
              search={
                <Input
                  size="sm"
                  type="search"
                  icon={<Search className="h-4 w-4" aria-hidden />}
                  aria-label={t('console.tenants.search')}
                  placeholder={t('console.tenants.search')}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              }
              filters={
                <SegmentedControl<Filter>
                  size="sm"
                  value={filter}
                  onChange={setFilter}
                  aria-label={t('console.tenants.filter')}
                  options={(Object.keys(FILTERS) as Filter[]).map((k) => ({
                    value: k,
                    label: `${t(`console.tenants.tabs.${k}`)} ${counts[k]}`,
                  }))}
                />
              }
            />
          }
        >
          <Table aria-label={t('console.tenants.title')}>
            <thead>
              <tr>
                <Th sticky>{t('console.cols.organisation')}</Th>
                <Th sticky>{t('console.cols.region')}</Th>
                <Th sticky>{t('console.cols.plan')}</Th>
                <Th sticky>{t('console.cols.setup')}</Th>
                <Th sticky>{t('console.cols.members')}</Th>
                <Th sticky>{t('console.cols.health')}</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => {
                const flags = (x.health ?? []).filter((h) => h !== 'suspended')
                const done = x.setup?.completed ?? 0
                const total = x.setup?.total || 7
                return (
                  <Tr
                    key={x.id}
                    interactive
                    onClick={() => onOpen(x.id)}
                    data-tenant={x.name}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onOpen(x.id)
                    }}
                  >
                    <Td>
                      <span className="flex min-w-0 items-baseline gap-2.5">
                        <span className="max-w-[280px] truncate font-medium text-[var(--text-primary)]">
                          {zh && x.nameZh ? x.nameZh : x.name}
                        </span>
                        <span className="hidden truncate font-mono text-caption text-[var(--text-tertiary)] xl:inline">
                          {x.uscc ?? x.slug}
                        </span>
                      </span>
                    </Td>
                    <Td muted>
                      {regionLabel(x.region, i18n.language)} · {t(`console.market.${x.market}`)}
                    </Td>
                    <Td>
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {x.plan === 'trial' ? (
                          <TrialBadge facts={x} plan={x.plan} />
                        ) : (
                          <span>{t(`console.plans.${x.plan}`)}</span>
                        )}
                        {x.upgradeRequested && (
                          <StatusPill tone="brand" size="sm">
                            {t('console.trial.requested')}
                          </StatusPill>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-tertiary)]" aria-hidden>
                          <span
                            className="block h-full rounded-full bg-[var(--color-signal)]"
                            style={{ width: `${(done / total) * 100}%` }}
                          />
                        </span>
                        <span className="text-caption tabular-nums text-[var(--text-secondary)]">
                          {t('console.tenants.setupValue', { done, total })}
                        </span>
                      </span>
                    </Td>
                    <Td muted className="tabular-nums">
                      {t('console.tenants.membersValue', { count: x.members, pending: x.pendingInvites })}
                    </Td>
                    <Td>
                      <span className="flex flex-wrap items-center gap-1.5">
                        {x.status === 'suspended' ? (
                          <StatusPill tone="neutral" size="sm">
                            {t('console.status.suspended')}
                          </StatusPill>
                        ) : flags.length ? (
                          flags.map((h) => (
                            <StatusPill key={h} tone="warning" size="sm">
                              {t(`console.health.${h}`)}
                            </StatusPill>
                          ))
                        ) : (
                          <StatusPill tone="success" size="sm">
                            {t('console.health.ok')}
                          </StatusPill>
                        )}
                        {x.lastActivity && (
                          <span className="hidden text-caption text-[var(--text-tertiary)] xl:inline">
                            {f.relative(x.lastActivity)}
                          </span>
                        )}
                      </span>
                    </Td>
                  </Tr>
                )
              })}
            </tbody>
          </Table>
        </TableFrame>
      </StateBoundary>
    </>
  )
}
