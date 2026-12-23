import { useTranslation } from 'react-i18next'
import {
  Section,
  SkeletonTable,
  StateBoundary,
  StatusPill,
  Table,
  TableFrame,
  Td,
  Th,
  type PillTone,
} from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import type { AssuranceRequest } from '../../../lib/api/assurance'
import { shortHash } from '../model'

const TONE: Record<AssuranceRequest['status'], PillTone> = {
  pending: 'warning',
  signed: 'success',
  rejected: 'danger',
  withdrawn: 'neutral',
}

/** Who was asked to assure this cycle, at what level, and the signed statement's hash. */
export default function EngagementSection({
  engagements,
  loading,
  error,
  onRetry,
}: {
  engagements: AssuranceRequest[] | undefined
  loading: boolean
  error: unknown
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const f = useFmt()
  return (
    <Section title={t('auditor.engagement.title')} description={t('auditor.engagement.description')}>
      <StateBoundary
        loading={loading}
        error={error}
        hasData={engagements !== undefined}
        onRetry={onRetry}
        empty={engagements?.length === 0}
        compact
        skeleton={<SkeletonTable rows={2} cols={6} />}
        errorState={{ title: t('auditor.engagement.loadTitle'), body: t('auditor.view.unableToLoadBody') }}
        emptyState={{
          art: 'inbox',
          framed: true,
          density: 'compact',
          title: t('auditor.engagement.emptyTitle'),
          body: t('auditor.engagement.emptyBody'),
        }}
      >
        {() => (
          <TableFrame>
            <Table className="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{t('auditor.engagement.cols.provider')}</Th>
                  <Th>{t('auditor.engagement.cols.level')}</Th>
                  <Th>{t('auditor.engagement.cols.standard')}</Th>
                  <Th>{t('auditor.engagement.cols.status')}</Th>
                  <Th>{t('auditor.engagement.cols.signed')}</Th>
                  <Th>{t('auditor.engagement.cols.statement')}</Th>
                </tr>
              </thead>
              <tbody>
                {(engagements ?? []).map((e) => (
                  <tr key={e.id}>
                    <Td>
                      <div className="font-medium text-[var(--text-primary)]">
                        {e.auditor_firm ?? e.auditor_name ?? e.auditor_email}
                      </div>
                      <div className="text-caption text-[var(--text-tertiary)]">
                        {e.auditor_name ? `${e.auditor_name} · ${e.auditor_email}` : e.auditor_email}
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {e.opinion_type ? (
                        t(`auditor.upload.${e.opinion_type}`)
                      ) : (
                        <span className="text-[var(--text-tertiary)]">—</span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{e.isae_reference ?? '—'}</Td>
                    <Td>
                      <StatusPill tone={TONE[e.status]} dot size="sm">
                        {t(`auditor.engagement.status.${e.status}`)}
                      </StatusPill>
                    </Td>
                    <Td className="whitespace-nowrap tabular-nums">
                      {e.signed_at ? (
                        <>
                          <div className="text-[var(--text-primary)]">{f.tableDate(e.signed_at)}</div>
                          {e.signed_by && <div className="text-caption text-[var(--text-tertiary)]">{e.signed_by}</div>}
                        </>
                      ) : (
                        <span className="text-[var(--text-tertiary)]">
                          {t('auditor.engagement.requestedOn', { date: f.date(e.requested_at) })}
                        </span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap font-mono text-caption" title={e.statement_sha256 ?? undefined}>
                      {e.statement_sha256 ? (
                        shortHash(e.statement_sha256)
                      ) : (
                        <span className="font-sans text-[var(--text-tertiary)]">
                          {t('auditor.engagement.noStatement')}
                        </span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableFrame>
        )}
      </StateBoundary>
    </Section>
  )
}
