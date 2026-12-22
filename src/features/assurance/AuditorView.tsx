import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Link2, Shield } from 'lucide-react'
import {
  Button,
  PageHeader,
  Section,
  SkeletonTable,
  StatLedger,
  StateBoundary,
  StatusPill,
  type StatLedgerItem,
} from '../../ui'
import SetupGuard from '../../components/SetupGuard'
import { useEntities, useOrgBrand } from '../../lib/queries'
import { useCanOpen } from '../../lib/routeAccess'
import { useFmt } from '../../lib/fmt'
import { useApprovedFigures, useEngagements } from './queries'
import { buildFigures, type FigureRow } from './model'
import EngagementSection from './components/EngagementSection'
import FiguresTable from './components/FiguresTable'
import LineageSheet from './components/LineageSheet'

/**
 * /reports/auditor — the auditor's read-only workspace for the open cycle:
 * coverage of approved figures, the assurance engagement, and every approved
 * figure with its lineage (content hash recomputed in the browser).
 */
export default function AuditorView() {
  const { t } = useTranslation()
  const f = useFmt()
  const brand = useOrgBrand()
  const canOpen = useCanOpen()
  const navigate = useNavigate()
  const figures = useApprovedFigures()
  const entities = useEntities()
  const engagements = useEngagements(figures.periodId)
  const [openId, setOpenId] = useState<string | null>(null)

  const sections = useMemo(
    () => buildFigures(figures.items ?? [], figures.approved ?? []),
    [figures.items, figures.approved],
  )
  const rows = useMemo(() => sections.flatMap((s) => s.rows), [sections])
  const openRow = rows.find((r) => r.item.id === openId) ?? null

  if (figures.items && figures.items.length === 0) return <SetupGuard onReady={figures.refetch} />

  const approvedRows = rows.filter((r) => r.approvals.length > 0)
  const entityIds = new Set(approvedRows.flatMap((r) => r.approvals.map((a) => a.entityId)))
  const coverage = rows.length ? (approvedRows.length / rows.length) * 100 : 0
  const signed = engagements.data?.find((e) => e.status === 'signed')
  const requested = engagements.data?.find((e) => e.status === 'pending')
  const year = figures.period?.year ?? null
  const orgName = brand.name && brand.name !== 'Nexus' ? brand.name : t('auditor.view.orgFallback')
  const loading = figures.isPending

  const stats: StatLedgerItem[] = [
    { id: 'approved', label: t('auditor.kpi.approved'), value: approvedRows.length, loading },
    {
      id: 'coverage',
      label: t('auditor.kpi.coverage'),
      value: coverage,
      format: 'percent',
      precision: 0,
      hint: t('auditor.kpi.coverageHint', { approved: f.number(approvedRows.length), total: f.number(rows.length) }),
      loading,
    },
    { id: 'entities', label: t('auditor.kpi.entities'), value: entityIds.size, loading },
    {
      id: 'statement',
      label: t('auditor.kpi.statement'),
      value: signed
        ? t('auditor.kpi.statementSigned')
        : requested
          ? t('auditor.kpi.statementPending')
          : t('auditor.kpi.statementNone'),
      tone: signed ? 'success' : requested ? 'warning' : 'neutral',
      hint: signed?.signed_at ? f.date(signed.signed_at) : undefined,
      loading: engagements.isPending,
    },
  ]

  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          eyebrow={t('auditor.view.eyebrow')}
          title={year ? t('auditor.view.title', { org: orgName, year }) : orgName}
          description={t('auditor.view.intro')}
          meta={
            <StatusPill tone="brand" icon={<Shield />} size="sm">
              {t('auditor.view.readOnly')}
            </StatusPill>
          }
          actions={
            canOpen('/admin/audit-chain') ? (
              <Button
                variant="secondary"
                icon={<Link2 className="h-4 w-4" />}
                onClick={() => navigate('/admin/audit-chain')}
              >
                {t('auditor.view.openChain')}
              </Button>
            ) : undefined
          }
        />
        <StatLedger items={stats} aria-label={t('auditor.kpi.label')} />
      </div>

      <Section
        title={t('auditor.figures.title')}
        description={year ? t('auditor.figures.description', { year }) : t('auditor.figures.noPeriod')}
      >
        <StateBoundary
          loading={loading}
          error={figures.error}
          hasData={figures.items !== undefined && figures.approved !== undefined}
          onRetry={figures.refetch}
          skeleton={<SkeletonTable rows={8} cols={6} />}
          errorState={{ title: t('auditor.view.unableToLoad'), body: t('auditor.view.unableToLoadBody') }}
        >
          {() => (
            <FiguresTable sections={sections} selectedId={openId} onOpen={(r: FigureRow) => setOpenId(r.item.id)} />
          )}
        </StateBoundary>
      </Section>

      <EngagementSection
        engagements={engagements.data}
        loading={engagements.isPending}
        error={engagements.error}
        onRetry={() => void engagements.refetch()}
      />

      <LineageSheet row={openRow} entities={entities.data ?? []} year={year} onClose={() => setOpenId(null)} />
    </div>
  )
}
