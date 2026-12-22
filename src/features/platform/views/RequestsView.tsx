import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Inbox } from 'lucide-react'
import {
  PageHeader,
  SegmentedControl,
  SkeletonTable,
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
import type { UpgradeRequestRow, UpgradeStatus } from '../api'
import { useUpgradeRequests } from '../queries'
import TrialBadge from '../components/TrialBadge'
import RequestSheet from '../components/RequestSheet'
import { requestTone } from '../components/requestTone'

type Filter = UpgradeStatus | 'all'
const FILTERS: Filter[] = ['open', 'contacted', 'converted', 'declined', 'all']

/** Requests for the full platform, open first; a row opens its detail sheet with the actions. */
export default function RequestsView() {
  const { t, i18n } = useTranslation()
  const f = useFmt()
  const requests = useUpgradeRequests()
  const [filter, setFilter] = useState<Filter>('open')
  const [openId, setOpenId] = useState<string | null>(null)
  const zh = i18n.language.startsWith('zh')
  const list = useMemo<UpgradeRequestRow[]>(() => requests.data ?? [], [requests.data])
  const shown = filter === 'all' ? list : list.filter((r) => r.status === filter)
  const count = (k: Filter) => (k === 'all' ? list.length : list.filter((r) => r.status === k).length)
  const current = list.find((r) => r.id === openId) ?? null

  return (
    <>
      <PageHeader title={t('console.requests.title')} description={t('console.requests.intro')} />
      <StateBoundary
        loading={requests.isPending}
        error={requests.error}
        onRetry={() => void requests.refetch()}
        empty={requests.isSuccess && shown.length === 0}
        skeleton={<SkeletonTable rows={6} cols={6} framed />}
        errorState={{ title: t('console.requests.errorTitle') }}
        emptyState={{
          icon: <Inbox className="h-5 w-5" aria-hidden />,
          title: t(`console.requests.empty.${filter === 'open' ? 'open' : 'other'}`),
          body: filter === 'open' ? t('console.requests.empty.openBody') : undefined,
          framed: true,
        }}
      >
        <TableFrame
          toolbar={
            <TableToolbar
              filters={
                <SegmentedControl<Filter>
                  size="sm"
                  value={filter}
                  onChange={setFilter}
                  aria-label={t('console.requests.filter')}
                  options={FILTERS.map((k) => ({
                    value: k,
                    label: `${t(`console.requests.filters.${k}`)} ${count(k)}`,
                  }))}
                />
              }
            />
          }
        >
          <Table aria-label={t('console.requests.title')}>
            <thead>
              <tr>
                <Th sticky>{t('console.cols.organisation')}</Th>
                <Th sticky>{t('console.requests.requester')}</Th>
                <Th sticky numeric>
                  {t('console.requests.seatsEstimate')}
                </Th>
                <Th sticky>{t('console.requests.trial')}</Th>
                <Th sticky>{t('console.cols.status')}</Th>
                <Th sticky>{t('console.requests.received')}</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <Tr
                  key={r.id}
                  interactive
                  selected={r.id === openId}
                  onClick={() => setOpenId(r.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setOpenId(r.id)
                  }}
                  data-request={r.orgName}
                >
                  <Td>
                    <span className="block max-w-[260px] truncate font-medium text-[var(--text-primary)]">
                      {zh && r.orgNameZh ? r.orgNameZh : r.orgName}
                    </span>
                    <span className="block truncate font-mono text-caption text-[var(--text-tertiary)]">
                      {r.orgSlug}
                    </span>
                  </Td>
                  <Td muted>
                    <span className="block max-w-[220px] truncate">{r.requestedBy?.name ?? '—'}</span>
                    <span className="block truncate text-caption">{r.requestedBy?.email}</span>
                  </Td>
                  <Td numeric>{r.seats ?? '—'}</Td>
                  <Td>
                    {r.plan === 'trial' ? (
                      <TrialBadge facts={r} plan={r.plan} showSource={false} />
                    ) : (
                      <span className="text-[var(--text-secondary)]">
                        {t(`console.plans.${r.plan}`, { defaultValue: r.plan })}
                      </span>
                    )}
                  </Td>
                  <Td>
                    <StatusPill tone={requestTone(r.status)} size="sm" dot={r.status === 'open'}>
                      {t(`console.requests.status.${r.status}`)}
                    </StatusPill>
                  </Td>
                  <Td muted title={f.dateTime(r.createdAt)}>
                    {f.relative(r.createdAt)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableFrame>
      </StateBoundary>
      <RequestSheet request={current} onClose={() => setOpenId(null)} />
    </>
  )
}
