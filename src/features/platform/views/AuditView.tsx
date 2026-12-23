import { useTranslation } from 'react-i18next'
import { PageHeader, SkeletonTable, StateBoundary, Table, TableFrame, Td, Th, Tr } from '../../../ui'
import { useFmt } from '../../../lib/fmt'
import { useOperatorAudit } from '../queries'

/** Every action taken by Nexus operators, newest first. */
export default function AuditView() {
  const { t } = useTranslation()
  const f = useFmt()
  const audit = useOperatorAudit(true)
  return (
    <>
      <PageHeader title={t('console.audit.title')} description={t('console.audit.intro')} />
      <StateBoundary
        loading={audit.isPending}
        error={audit.error}
        onRetry={() => void audit.refetch()}
        empty={audit.isSuccess && audit.data.length === 0}
        emptyState={{ title: t('console.audit.empty'), framed: true }}
        skeleton={<SkeletonTable rows={8} cols={4} framed />}
      >
        <TableFrame>
          <Table aria-label={t('console.audit.title')}>
            <thead>
              <tr>
                <Th sticky>{t('console.audit.when')}</Th>
                <Th sticky>{t('console.audit.operator')}</Th>
                <Th sticky>{t('console.audit.action')}</Th>
                <Th sticky>{t('console.audit.target')}</Th>
              </tr>
            </thead>
            <tbody>
              {(audit.data ?? []).map((a) => (
                <Tr key={a.id}>
                  <Td muted className="whitespace-nowrap tabular-nums">
                    {f.tableDateTime(a.created_at)}
                  </Td>
                  <Td muted>{a.operator_email}</Td>
                  <Td className="font-medium text-[var(--text-primary)]">
                    {t(`console.actions.${a.action.replace(/\./g, '_')}`, { defaultValue: a.action })}
                  </Td>
                  <Td muted>
                    <span className="block max-w-[320px] truncate">{a.target_name ?? '—'}</span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableFrame>
      </StateBoundary>
    </>
  )
}
